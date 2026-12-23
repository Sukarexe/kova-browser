use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension};
use tokio::sync::{mpsc, oneshot};
use uuid::Uuid;

pub enum DbWriteOp {
    UpsertTab(TabRecord),
    DeleteTab(String),
    UpdateTabPositions(Vec<String>),
    RecordVisit {
        url: String,
        title: String,
        favicon: Option<String>,
    },
    SetSetting {
        key: String,
        value: String,
    },
    UpsertDownload(DownloadItem),
    Flush(oneshot::Sender<()>),
}

use crate::models::{
    BookmarkItem, DownloadItem, ExtensionItem, HistoryItem, QuickNote,
    SearchEngineItem, TabGroup, TabRecord, UserscriptItem, Workspace,
};

pub struct Database {
    conn: Connection,
}

impl Database {
    pub fn open(path: &Path) -> Result<Self, String> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)
                .map_err(|e| format!("Failed creating DB parent directory: {e}"))?;
        }
        let conn = Connection::open(path).map_err(|e| format!("Failed opening SQLite DB: {e}"))?;
        conn.execute_batch(
            "
            PRAGMA journal_mode = WAL;
            PRAGMA synchronous = NORMAL;
            PRAGMA foreign_keys = ON;
            PRAGMA busy_timeout = 5000;
            ",
        )
        .map_err(|e| format!("Failed configuring SQLite pragmas: {e}"))?;

        let db = Self { conn };
        db.init_schema()?;
        db.seed_defaults()?;
        Ok(db)
    }

    fn ensure_column(&self, table: &str, column: &str, ddl_type: &str) -> Result<(), String> {
        let mut stmt = self
            .conn
            .prepare(&format!("PRAGMA table_info({table})"))
            .map_err(|e| e.to_string())?;
        let exists = stmt
            .query_map([], |row| row.get::<_, String>(1))
            .map_err(|e| e.to_string())?
            .filter_map(Result::ok)
            .any(|name| name.eq_ignore_ascii_case(column));
        if !exists {
            self.conn
                .execute(
                    &format!("ALTER TABLE {table} ADD COLUMN {column} {ddl_type}"),
                    [],
                )
                .map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    fn init_schema(&self) -> Result<(), String> {
        self.conn
            .execute_batch(
                "
                CREATE TABLE IF NOT EXISTS workspaces (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    icon TEXT NOT NULL,
                    color TEXT NOT NULL,
                    is_default INTEGER NOT NULL DEFAULT 0,
                    position INTEGER NOT NULL DEFAULT 0
                );

                CREATE TABLE IF NOT EXISTS tab_groups (
                    id TEXT PRIMARY KEY,
                    workspace_id TEXT NOT NULL DEFAULT 'main',
                    name TEXT NOT NULL,
                    color TEXT NOT NULL,
                    collapsed INTEGER NOT NULL DEFAULT 0,
                    position INTEGER NOT NULL DEFAULT 0
                );

                CREATE TABLE IF NOT EXISTS tabs (
                    id TEXT PRIMARY KEY,
                    workspace_id TEXT NOT NULL DEFAULT 'main',
                    group_id TEXT,
                    url TEXT NOT NULL,
                    title TEXT NOT NULL,
                    favicon TEXT,
                    is_pinned INTEGER NOT NULL DEFAULT 0,
                    is_private INTEGER NOT NULL DEFAULT 0,
                    is_muted INTEGER NOT NULL DEFAULT 0,
                    zoom_level REAL NOT NULL DEFAULT 1.0,
                    position INTEGER NOT NULL DEFAULT 0,
                    last_accessed INTEGER NOT NULL DEFAULT 0
                );

                CREATE TABLE IF NOT EXISTS bookmarks (
                    id TEXT PRIMARY KEY,
                    parent_id TEXT,
                    workspace_id TEXT,
                    title TEXT NOT NULL,
                    url TEXT,
                    favicon TEXT,
                    is_folder INTEGER NOT NULL DEFAULT 0,
                    position INTEGER NOT NULL DEFAULT 0,
                    created_at INTEGER NOT NULL DEFAULT 0
                );

                CREATE TABLE IF NOT EXISTS history (
                    id TEXT PRIMARY KEY,
                    profile_id TEXT NOT NULL DEFAULT 'default',
                    url TEXT NOT NULL,
                    title TEXT NOT NULL,
                    favicon TEXT,
                    visit_count INTEGER NOT NULL DEFAULT 1,
                    last_visited INTEGER NOT NULL DEFAULT 0
                );

                CREATE TABLE IF NOT EXISTS downloads (
                    id TEXT PRIMARY KEY,
                    url TEXT NOT NULL,
                    filename TEXT NOT NULL,
                    filepath TEXT NOT NULL,
                    total_bytes INTEGER NOT NULL DEFAULT 0,
                    received_bytes INTEGER NOT NULL DEFAULT 0,
                    status TEXT NOT NULL,
                    started_at INTEGER NOT NULL DEFAULT 0
                );

                CREATE TABLE IF NOT EXISTS userscripts (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    match_pattern TEXT NOT NULL,
                    code TEXT NOT NULL,
                    enabled INTEGER NOT NULL DEFAULT 1,
                    created_at INTEGER NOT NULL DEFAULT 0
                );

                CREATE TABLE IF NOT EXISTS extensions (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    version TEXT NOT NULL,
                    description TEXT NOT NULL DEFAULT '',
                    path TEXT NOT NULL,
                    enabled INTEGER NOT NULL DEFAULT 1,
                    webview_ext_id TEXT,
                    has_content_scripts INTEGER NOT NULL DEFAULT 0,
                    installed_at INTEGER NOT NULL DEFAULT 0
                );

                CREATE TABLE IF NOT EXISTS settings (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS shield_whitelist (
                    domain TEXT PRIMARY KEY
                );

                CREATE TABLE IF NOT EXISTS shield_custom_rules (
                    rule TEXT PRIMARY KEY
                );

                CREATE TABLE IF NOT EXISTS credentials (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    url TEXT NOT NULL,
                    username TEXT NOT NULL,
                    password_enc TEXT NOT NULL,
                    note TEXT,
                    created_at INTEGER NOT NULL DEFAULT 0
                );

                CREATE TABLE IF NOT EXISTS search_engines (
                    id TEXT PRIMARY KEY,
                    keyword TEXT NOT NULL,
                    name TEXT NOT NULL,
                    url_template TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS notes (
                    id TEXT PRIMARY KEY,
                    title TEXT NOT NULL,
                    content TEXT NOT NULL,
                    updated_at INTEGER NOT NULL DEFAULT 0
                );

                CREATE TABLE IF NOT EXISTS favicon_cache (
                    origin TEXT PRIMARY KEY,
                    file_path TEXT NOT NULL,
                    mime_type TEXT NOT NULL,
                    fetched_at INTEGER NOT NULL
                );
                ",
            )
            .map_err(|e| format!("Failed creating SQLite schema: {e}"))?;

        // Backward-compatible upgrades when opening an older Kova/Sequoia DB
        let migrations = [
            ("workspaces", "icon", "TEXT NOT NULL DEFAULT 'globe'"),
            ("workspaces", "color", "TEXT NOT NULL DEFAULT '#3b82f6'"),
            ("workspaces", "is_default", "INTEGER NOT NULL DEFAULT 0"),
            ("workspaces", "position", "INTEGER NOT NULL DEFAULT 0"),
            ("tab_groups", "workspace_id", "TEXT NOT NULL DEFAULT 'main'"),
            ("tab_groups", "collapsed", "INTEGER NOT NULL DEFAULT 0"),
            ("tab_groups", "position", "INTEGER NOT NULL DEFAULT 0"),
            ("tabs", "workspace_id", "TEXT NOT NULL DEFAULT 'main'"),
            ("tabs", "group_id", "TEXT"),
            ("tabs", "favicon", "TEXT"),
            ("tabs", "is_pinned", "INTEGER NOT NULL DEFAULT 0"),
            ("tabs", "is_private", "INTEGER NOT NULL DEFAULT 0"),
            ("tabs", "is_muted", "INTEGER NOT NULL DEFAULT 0"),
            ("tabs", "zoom_level", "REAL NOT NULL DEFAULT 1.0"),
            ("tabs", "position", "INTEGER NOT NULL DEFAULT 0"),
            ("tabs", "last_accessed", "INTEGER NOT NULL DEFAULT 0"),
            ("bookmarks", "parent_id", "TEXT"),
            ("bookmarks", "workspace_id", "TEXT"),
            ("bookmarks", "url", "TEXT"),
            ("bookmarks", "favicon", "TEXT"),
            ("bookmarks", "is_folder", "INTEGER NOT NULL DEFAULT 0"),
            ("bookmarks", "position", "INTEGER NOT NULL DEFAULT 0"),
            ("bookmarks", "created_at", "INTEGER NOT NULL DEFAULT 0"),
            ("history", "profile_id", "TEXT NOT NULL DEFAULT 'default'"),
            ("history", "favicon", "TEXT"),
            ("history", "visit_count", "INTEGER NOT NULL DEFAULT 1"),
            ("history", "last_visited", "INTEGER NOT NULL DEFAULT 0"),
            ("downloads", "total_bytes", "INTEGER NOT NULL DEFAULT 0"),
            ("downloads", "received_bytes", "INTEGER NOT NULL DEFAULT 0"),
            ("downloads", "status", "TEXT NOT NULL DEFAULT 'completed'"),
            ("downloads", "started_at", "INTEGER NOT NULL DEFAULT 0"),
            ("userscripts", "match_pattern", "TEXT NOT NULL DEFAULT '*://*/*'"),
            ("userscripts", "code", "TEXT NOT NULL DEFAULT ''"),
            ("userscripts", "enabled", "INTEGER NOT NULL DEFAULT 1"),
            ("userscripts", "created_at", "INTEGER NOT NULL DEFAULT 0"),
            ("extensions", "description", "TEXT NOT NULL DEFAULT ''"),
            ("extensions", "path", "TEXT NOT NULL DEFAULT ''"),
            ("extensions", "enabled", "INTEGER NOT NULL DEFAULT 1"),
            ("extensions", "webview_ext_id", "TEXT"),
            ("extensions", "has_content_scripts", "INTEGER NOT NULL DEFAULT 0"),
            ("extensions", "installed_at", "INTEGER NOT NULL DEFAULT 0"),
        ];
        for (table, column, ddl) in migrations {
            self.ensure_column(table, column, ddl)?;
        }

        // Carry over legacy comma/JSON whitelist setting if present
        if let Ok(Some(raw_wl)) = self.get_setting("adblockWhitelistedDomains") {
            if let Ok(list) = serde_json::from_str::<Vec<String>>(&raw_wl) {
                for dom in list {
                    let _ = self.add_whitelist_domain(&dom);
                }
            }
        }

        Ok(())
    }

    fn seed_defaults(&self) -> Result<(), String> {
        let ws_count: i64 = self
            .conn
            .query_row("SELECT COUNT(*) FROM workspaces", [], |r| r.get(0))
            .map_err(|e| e.to_string())?;
        if ws_count == 0 {
            let defaults = [
                ("main", "Main", "globe", "#3b82f6", 1, 0),
                ("dev", "Dev", "code", "#10b981", 0, 1),
                ("study", "Study", "book", "#8b5cf6", 0, 2),
                ("gaming", "Gaming", "gamepad", "#f59e0b", 0, 3),
            ];
            for (id, name, icon, color, is_def, pos) in defaults {
                self.conn
                    .execute(
                        "INSERT OR IGNORE INTO workspaces (id, name, icon, color, is_default, position) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                        params![id, name, icon, color, is_def, pos],
                    )
                    .map_err(|e| e.to_string())?;
            }
        }

        let bm_count: i64 = self
            .conn
            .query_row("SELECT COUNT(*) FROM bookmarks", [], |r| r.get(0))
            .map_err(|e| e.to_string())?;
        if bm_count == 0 {
            let now = Utc::now().timestamp();
            self.conn
                .execute(
                    "INSERT OR IGNORE INTO bookmarks (id, parent_id, workspace_id, title, url, favicon, is_folder, position, created_at) VALUES ('favorites', NULL, NULL, 'Favorites', NULL, NULL, 1, 0, ?1)",
                    params![now],
                )
                .map_err(|e| e.to_string())?;

            let seeds = [
                ("GitHub", "https://github.com", 0),
                ("YouTube", "https://www.youtube.com", 1),
                ("Rust Docs", "https://doc.rust-lang.org", 2),
                ("Wikipedia", "https://www.wikipedia.org", 3),
                ("Hacker News", "https://news.ycombinator.com", 4),
            ];
            for (title, url, pos) in seeds {
                self.conn
                    .execute(
                        "INSERT INTO bookmarks (id, parent_id, workspace_id, title, url, favicon, is_folder, position, created_at) VALUES (?1, 'favorites', NULL, ?2, ?3, NULL, 0, ?4, ?5)",
                        params![Uuid::new_v4().to_string(), title, url, pos, now],
                    )
                    .map_err(|e| e.to_string())?;
            }
        }

        let defaults_settings = [
            ("theme", "dark"),
            ("surfaceMode", "solid"),
            ("layoutMode", "separate"),
            ("searchEngine", "google"),
            ("shieldEnabled", "true"),
            ("hibernationMinutes", "10"),
            ("tabSleepMinutes", "5"),
            ("kovaSearchSkinEnabled", "true"),
            ("kovaFinish", "sky"),
            ("onboardingCompleted", "0"),
            ("uiLanguage", "en"),
            ("bookmarksBarVisible", "false"),
            ("shieldFiltersUpdatedAt", "0"),
            ("startBackdrop", "obsidian-sky"),
            ("startCustomBg", ""),
            ("startShowClock", "true"),
            ("startShowShortcuts", "true"),
        ];
        for (k, v) in defaults_settings {
            self.conn
                .execute(
                    "INSERT OR IGNORE INTO settings (key, value) VALUES (?1, ?2)",
                    params![k, v],
                )
                .map_err(|e| e.to_string())?;
        }

        // Keep ONLY real web search engines
        let _ = self.conn.execute(
            "DELETE FROM search_engines WHERE id IN ('youtube', 'github')",
            [],
        );
        let engines = [
            ("google", "g", "Kova Search", "https://www.google.com/search?q="),
            ("duckduckgo", "d", "DuckDuckGo", "https://duckduckgo.com/?q="),
            ("bing", "b", "Bing", "https://www.bing.com/search?q="),
            ("brave", "br", "Brave Search", "https://search.brave.com/search?q="),
        ];
        for (id, kw, name, tmpl) in engines {
            let _ = self.conn.execute(
                "INSERT INTO search_engines (id, keyword, name, url_template) VALUES (?1, ?2, ?3, ?4)
                 ON CONFLICT(id) DO UPDATE SET name = excluded.name, url_template = excluded.url_template",
                params![id, kw, name, tmpl],
            );
        }

        Ok(())
    }

    pub fn get_favicon_cache_entry(
        &self,
        origin: &str,
    ) -> Result<Option<(String, String, i64)>, String> {
        self.conn
            .query_row(
                "SELECT file_path, mime_type, fetched_at FROM favicon_cache WHERE origin = ?1",
                params![origin],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
            )
            .optional()
            .map_err(|e| e.to_string())
    }

    pub fn upsert_favicon_cache_entry(
        &self,
        origin: &str,
        file_path: &str,
        mime_type: &str,
        fetched_at: i64,
    ) -> Result<(), String> {
        self.conn
            .execute(
                "INSERT INTO favicon_cache (origin, file_path, mime_type, fetched_at) VALUES (?1, ?2, ?3, ?4)
                 ON CONFLICT(origin) DO UPDATE SET file_path = excluded.file_path, mime_type = excluded.mime_type, fetched_at = excluded.fetched_at",
                params![origin, file_path, mime_type, fetched_at],
            )
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn clear_favicon_cache(&self) -> Result<(), String> {
        self.conn
            .execute("DELETE FROM favicon_cache", [])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    // -------------------------------------------------------------------------
    // Workspaces
    // -------------------------------------------------------------------------

    pub fn get_workspaces(&self) -> Result<Vec<Workspace>, String> {
        let mut stmt = self
            .conn
            .prepare("SELECT id, name, icon, color, is_default, position FROM workspaces ORDER BY position ASC")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |row| {
                Ok(Workspace {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    icon: row.get(2)?,
                    color: row.get(3)?,
                    is_default: row.get::<_, i64>(4)? != 0,
                    position: row.get(5)?,
                })
            })
            .map_err(|e| e.to_string())?;
        Ok(rows.filter_map(Result::ok).collect())
    }

    pub fn create_workspace(&self, name: &str, icon: &str, color: &str) -> Result<Workspace, String> {
        let pos: i64 = self
            .conn
            .query_row("SELECT COALESCE(MAX(position), -1) + 1 FROM workspaces", [], |r| r.get(0))
            .map_err(|e| e.to_string())?;
        let ws = Workspace {
            id: Uuid::new_v4().to_string(),
            name: name.trim().to_string(),
            icon: icon.trim().to_string(),
            color: color.trim().to_string(),
            is_default: false,
            position: pos,
        };
        self.conn
            .execute(
                "INSERT INTO workspaces (id, name, icon, color, is_default, position) VALUES (?1, ?2, ?3, ?4, 0, ?5)",
                params![ws.id, ws.name, ws.icon, ws.color, ws.position],
            )
            .map_err(|e| e.to_string())?;
        Ok(ws)
    }

    pub fn delete_workspace(&self, id: &str) -> Result<(), String> {
        let is_default: i64 = self
            .conn
            .query_row("SELECT is_default FROM workspaces WHERE id = ?1", params![id], |r| r.get(0))
            .optional()
            .map_err(|e| e.to_string())?
            .unwrap_or(0);
        if is_default != 0 || id == "main" {
            return Err("Cannot delete the default workspace.".to_string());
        }
        self.conn
            .execute("UPDATE tabs SET workspace_id = 'main' WHERE workspace_id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        self.conn
            .execute("DELETE FROM tab_groups WHERE workspace_id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        self.conn
            .execute("DELETE FROM workspaces WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    // -------------------------------------------------------------------------
    // Tabs & Tab Groups
    // -------------------------------------------------------------------------

    pub fn get_all_tabs(&self) -> Result<Vec<TabRecord>, String> {
        let mut stmt = self
            .conn
            .prepare(
                "SELECT id, workspace_id, group_id, url, title, favicon, is_pinned, is_private, is_muted, zoom_level, position, last_accessed
                 FROM tabs WHERE is_private = 0 ORDER BY is_pinned DESC, position ASC",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |row| {
                let url: String = row.get(3)?;
                let is_internal = url == "kova://start" || url == "sequoia://start";
                let normalized_url = if url == "sequoia://start" {
                    "kova://start".to_string()
                } else {
                    url
                };
                Ok(TabRecord {
                    id: row.get(0)?,
                    workspace_id: row.get(1)?,
                    group_id: row.get(2)?,
                    url: normalized_url.clone(),
                    title: row.get(4)?,
                    favicon: row.get(5)?,
                    is_pinned: row.get::<_, i64>(6)? != 0,
                    is_private: row.get::<_, i64>(7)? != 0,
                    is_muted: row.get::<_, i64>(8)? != 0,
                    is_loading: false,
                    can_go_back: false,
                    can_go_forward: false,
                    is_secure: normalized_url.starts_with("https://") || is_internal,
                    theme_color: None,
                    zoom_level: row.get(9)?,
                    position: row.get(10)?,
                    last_accessed: row.get(11)?,
                    is_sleeping: !is_internal,
                    is_playing_audio: false,
                    blocked_count: 0,
                })
            })
            .map_err(|e| e.to_string())?;
        Ok(rows.filter_map(Result::ok).collect())
    }

    pub fn upsert_tab(&self, tab: &TabRecord) -> Result<(), String> {
        if tab.is_private {
            return Ok(());
        }
        self.conn
            .execute(
                "INSERT INTO tabs (id, workspace_id, group_id, url, title, favicon, is_pinned, is_private, is_muted, zoom_level, position, last_accessed)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 0, ?8, ?9, ?10, ?11)
                 ON CONFLICT(id) DO UPDATE SET
                   workspace_id = excluded.workspace_id,
                   group_id = excluded.group_id,
                   url = excluded.url,
                   title = excluded.title,
                   favicon = excluded.favicon,
                   is_pinned = excluded.is_pinned,
                   is_muted = excluded.is_muted,
                   zoom_level = excluded.zoom_level,
                   position = excluded.position,
                   last_accessed = excluded.last_accessed",
                params![
                    tab.id,
                    tab.workspace_id,
                    tab.group_id,
                    tab.url,
                    tab.title,
                    tab.favicon,
                    if tab.is_pinned { 1 } else { 0 },
                    if tab.is_muted { 1 } else { 0 },
                    tab.zoom_level,
                    tab.position,
                    tab.last_accessed
                ],
            )
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn delete_tab(&self, tab_id: &str) -> Result<(), String> {
        self.conn
            .execute("DELETE FROM tabs WHERE id = ?1", params![tab_id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn update_tab_positions(&self, ordered_ids: &[String]) -> Result<(), String> {
        for (idx, id) in ordered_ids.iter().enumerate() {
            self.conn
                .execute(
                    "UPDATE tabs SET position = ?1 WHERE id = ?2",
                    params![idx as i64, id],
                )
                .map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    pub fn get_tab_groups(&self, workspace_id: Option<&str>) -> Result<Vec<TabGroup>, String> {
        let sql = match workspace_id {
            Some(_) => "SELECT id, workspace_id, name, color, collapsed, position FROM tab_groups WHERE workspace_id = ?1 ORDER BY position ASC",
            None => "SELECT id, workspace_id, name, color, collapsed, position FROM tab_groups ORDER BY position ASC",
        };
        let mut stmt = self.conn.prepare(sql).map_err(|e| e.to_string())?;
        let map_row = |row: &rusqlite::Row| {
            Ok(TabGroup {
                id: row.get(0)?,
                workspace_id: row.get(1)?,
                name: row.get(2)?,
                color: row.get(3)?,
                collapsed: row.get::<_, i64>(4)? != 0,
                position: row.get(5)?,
            })
        };
        let list = if let Some(ws) = workspace_id {
            stmt.query_map(params![ws], map_row)
                .map_err(|e| e.to_string())?
                .filter_map(Result::ok)
                .collect()
        } else {
            stmt.query_map([], map_row)
                .map_err(|e| e.to_string())?
                .filter_map(Result::ok)
                .collect()
        };
        Ok(list)
    }

    pub fn create_tab_group(
        &self,
        workspace_id: &str,
        name: &str,
        color: &str,
    ) -> Result<TabGroup, String> {
        let pos: i64 = self
            .conn
            .query_row(
                "SELECT COALESCE(MAX(position), -1) + 1 FROM tab_groups WHERE workspace_id = ?1",
                params![workspace_id],
                |r| r.get(0),
            )
            .map_err(|e| e.to_string())?;
        let group = TabGroup {
            id: Uuid::new_v4().to_string(),
            workspace_id: workspace_id.to_string(),
            name: name.trim().to_string(),
            color: color.trim().to_string(),
            collapsed: false,
            position: pos,
        };
        self.conn
            .execute(
                "INSERT INTO tab_groups (id, workspace_id, name, color, collapsed, position) VALUES (?1, ?2, ?3, ?4, 0, ?5)",
                params![group.id, group.workspace_id, group.name, group.color, group.position],
            )
            .map_err(|e| e.to_string())?;
        Ok(group)
    }

    pub fn delete_tab_group(&self, id: &str) -> Result<(), String> {
        self.conn
            .execute("UPDATE tabs SET group_id = NULL WHERE group_id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        self.conn
            .execute("DELETE FROM tab_groups WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    // -------------------------------------------------------------------------
    // Bookmarks, History & Search Engines
    // -------------------------------------------------------------------------

    pub fn get_bookmarks(&self) -> Result<Vec<BookmarkItem>, String> {
        let mut stmt = self
            .conn
            .prepare(
                "SELECT id, parent_id, workspace_id, title, url, favicon, is_folder, position, created_at
                 FROM bookmarks ORDER BY is_folder DESC, position ASC, created_at ASC",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |row| {
                Ok(BookmarkItem {
                    id: row.get(0)?,
                    parent_id: row.get(1)?,
                    workspace_id: row.get(2)?,
                    title: row.get(3)?,
                    url: row.get(4)?,
                    favicon: row.get(5)?,
                    is_folder: row.get::<_, i64>(6)? != 0,
                    position: row.get(7)?,
                    created_at: row.get(8)?,
                })
            })
            .map_err(|e| e.to_string())?;
        Ok(rows.filter_map(Result::ok).collect())
    }

    pub fn add_bookmark(
        &self,
        parent_id: Option<&str>,
        workspace_id: Option<&str>,
        title: &str,
        url: Option<&str>,
        favicon: Option<&str>,
        is_folder: bool,
    ) -> Result<BookmarkItem, String> {
        if let Some(u) = url {
            if let Ok(Some(existing_id)) = self
                .conn
                .query_row("SELECT id FROM bookmarks WHERE url = ?1 LIMIT 1", params![u], |r| {
                    r.get::<_, String>(0)
                })
                .optional()
            {
                let mut stmt = self
                    .conn
                    .prepare("SELECT id, parent_id, workspace_id, title, url, favicon, is_folder, position, created_at FROM bookmarks WHERE id = ?1")
                    .map_err(|e| e.to_string())?;
                if let Ok(item) = stmt.query_row(params![existing_id], |row| {
                    Ok(BookmarkItem {
                        id: row.get(0)?,
                        parent_id: row.get(1)?,
                        workspace_id: row.get(2)?,
                        title: row.get(3)?,
                        url: row.get(4)?,
                        favicon: row.get(5)?,
                        is_folder: row.get::<_, i64>(6)? != 0,
                        position: row.get(7)?,
                        created_at: row.get(8)?,
                    })
                }) {
                    return Ok(item);
                }
            }
        }

        let pos: i64 = self
            .conn
            .query_row("SELECT COALESCE(MAX(position), -1) + 1 FROM bookmarks", [], |r| r.get(0))
            .map_err(|e| e.to_string())?;
        let item = BookmarkItem {
            id: Uuid::new_v4().to_string(),
            parent_id: parent_id.map(str::to_string),
            workspace_id: workspace_id.map(str::to_string),
            title: title.trim().to_string(),
            url: url.map(str::to_string),
            favicon: favicon.map(str::to_string),
            is_folder,
            position: pos,
            created_at: Utc::now().timestamp(),
        };
        self.conn
            .execute(
                "INSERT INTO bookmarks (id, parent_id, workspace_id, title, url, favicon, is_folder, position, created_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
                params![
                    item.id,
                    item.parent_id,
                    item.workspace_id,
                    item.title,
                    item.url,
                    item.favicon,
                    if item.is_folder { 1 } else { 0 },
                    item.position,
                    item.created_at
                ],
            )
            .map_err(|e| e.to_string())?;
        Ok(item)
    }

    pub fn delete_bookmark(&self, id: &str) -> Result<(), String> {
        self.conn
            .execute("DELETE FROM bookmarks WHERE id = ?1 OR parent_id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn search_bookmarks(&self, query: &str, limit: i64) -> Result<Vec<BookmarkItem>, String> {
        let like = format!("%{}%", query.trim());
        let mut stmt = self
            .conn
            .prepare(
                "SELECT id, parent_id, workspace_id, title, url, favicon, is_folder, position, created_at
                 FROM bookmarks WHERE is_folder = 0 AND (title LIKE ?1 OR url LIKE ?1)
                 LIMIT ?2",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![like, limit], |row| {
                Ok(BookmarkItem {
                    id: row.get(0)?,
                    parent_id: row.get(1)?,
                    workspace_id: row.get(2)?,
                    title: row.get(3)?,
                    url: row.get(4)?,
                    favicon: row.get(5)?,
                    is_folder: row.get::<_, i64>(6)? != 0,
                    position: row.get(7)?,
                    created_at: row.get(8)?,
                })
            })
            .map_err(|e| e.to_string())?;
        Ok(rows.filter_map(Result::ok).collect())
    }

    pub fn record_visit(
        &self,
        url: &str,
        title: &str,
        favicon: Option<&str>,
    ) -> Result<(), String> {
        let now = Utc::now().timestamp();
        let existing: Option<(String, i64)> = self
            .conn
            .query_row(
                "SELECT id, visit_count FROM history WHERE url = ?1 LIMIT 1",
                params![url],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()
            .map_err(|e| e.to_string())?;

        if let Some((id, count)) = existing {
            self.conn
                .execute(
                    "UPDATE history SET title = ?1, favicon = COALESCE(?2, favicon), visit_count = ?3, last_visited = ?4 WHERE id = ?5",
                    params![title, favicon, count + 1, now, id],
                )
                .map_err(|e| e.to_string())?;
        } else {
            self.conn
                .execute(
                    "INSERT INTO history (id, profile_id, url, title, favicon, visit_count, last_visited)
                     VALUES (?1, 'default', ?2, ?3, ?4, 1, ?5)",
                    params![Uuid::new_v4().to_string(), url, title, favicon, now],
                )
                .map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    pub fn get_history(&self, limit: i64) -> Result<Vec<HistoryItem>, String> {
        let mut stmt = self
            .conn
            .prepare(
                "SELECT id, url, title, favicon, visit_count, last_visited
                 FROM history ORDER BY last_visited DESC LIMIT ?1",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![limit], |row| {
                Ok(HistoryItem {
                    id: row.get(0)?,
                    url: row.get(1)?,
                    title: row.get(2)?,
                    favicon: row.get(3)?,
                    visit_count: row.get(4)?,
                    last_visited: row.get(5)?,
                })
            })
            .map_err(|e| e.to_string())?;
        Ok(rows.filter_map(Result::ok).collect())
    }

    pub fn search_history(&self, query: &str, limit: i64) -> Result<Vec<HistoryItem>, String> {
        let like = format!("%{}%", query.trim());
        let mut stmt = self
            .conn
            .prepare(
                "SELECT id, url, title, favicon, visit_count, last_visited
                 FROM history WHERE title LIKE ?1 OR url LIKE ?1
                 ORDER BY visit_count DESC, last_visited DESC LIMIT ?2",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![like, limit], |row| {
                Ok(HistoryItem {
                    id: row.get(0)?,
                    url: row.get(1)?,
                    title: row.get(2)?,
                    favicon: row.get(3)?,
                    visit_count: row.get(4)?,
                    last_visited: row.get(5)?,
                })
            })
            .map_err(|e| e.to_string())?;
        Ok(rows.filter_map(Result::ok).collect())
    }

    pub fn clear_history(&self) -> Result<(), String> {
        self.conn
            .execute("DELETE FROM history", [])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn get_top_sites(&self, limit: i64) -> Result<Vec<HistoryItem>, String> {
        let mut stmt = self
            .conn
            .prepare(
                "SELECT id, url, title, favicon, visit_count, last_visited
                 FROM history
                 WHERE (url LIKE 'http://%' OR url LIKE 'https://%')
                   AND url NOT LIKE 'http://localhost%'
                   AND url NOT LIKE 'https://localhost%'
                   AND url NOT LIKE 'http://127.0.0.1%'
                   AND url NOT LIKE 'https://127.0.0.1%'
                   AND url NOT LIKE 'http://0.0.0.0%'
                   AND url NOT LIKE 'https://0.0.0.0%'
                   AND url NOT LIKE '%accounts.google.com/gsi/%'
                   AND url NOT LIKE '%/oauth%'
                   AND url NOT LIKE '%/login/oauth%'
                   AND url NOT LIKE '%/signin%'
                 ORDER BY visit_count DESC, last_visited DESC
                 LIMIT ?1",
            )
            .map_err(|e| e.to_string())?;
        let fetch_limit = (limit * 3).max(limit);
        let rows = stmt
            .query_map(params![fetch_limit], |row| {
                Ok(HistoryItem {
                    id: row.get(0)?,
                    url: row.get(1)?,
                    title: row.get(2)?,
                    favicon: row.get(3)?,
                    visit_count: row.get(4)?,
                    last_visited: row.get(5)?,
                })
            })
            .map_err(|e| e.to_string())?;
        let mut out = Vec::new();
        for item in rows.filter_map(Result::ok) {
            if let Ok(parsed) = url::Url::parse(&item.url) {
                if let Some(host) = parsed.host_str() {
                    let h = host.to_ascii_lowercase();
                    if h == "localhost"
                        || h.ends_with(".local")
                        || h.parse::<std::net::IpAddr>().is_ok()
                        || h.starts_with('[')
                    {
                        continue;
                    }
                    out.push(item);
                    if out.len() >= limit as usize {
                        break;
                    }
                }
            }
        }
        Ok(out)
    }

    pub fn insert_imported_bookmark(&self, title: &str, url: &str) -> Result<bool, String> {
        let exists: bool = self
            .conn
            .query_row(
                "SELECT COUNT(*) FROM bookmarks WHERE url = ?1",
                params![url],
                |r| r.get::<_, i64>(0),
            )
            .map(|c| c > 0)
            .unwrap_or(false);
        if exists {
            return Ok(false);
        }
        let pos: i64 = self
            .conn
            .query_row(
                "SELECT COALESCE(MAX(position), -1) + 1 FROM bookmarks",
                [],
                |r| r.get(0),
            )
            .unwrap_or(0);
        let now = Utc::now().timestamp();
        self.conn
            .execute(
                "INSERT INTO bookmarks (id, parent_id, workspace_id, title, url, favicon, is_folder, position, created_at)
                 VALUES (?1, 'favorites', NULL, ?2, ?3, NULL, 0, ?4, ?5)",
                params![Uuid::new_v4().to_string(), title.trim(), url.trim(), pos, now],
            )
            .map_err(|e| e.to_string())?;
        Ok(true)
    }

    pub fn insert_imported_history(
        &self,
        url: &str,
        title: &str,
        visit_count: i64,
        last_visited: i64,
    ) -> Result<bool, String> {
        let existing: Option<(String, i64, i64)> = self
            .conn
            .query_row(
                "SELECT id, visit_count, last_visited FROM history WHERE url = ?1 LIMIT 1",
                params![url],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .optional()
            .map_err(|e| e.to_string())?;
        if let Some((id, prev_count, prev_ts)) = existing {
            self.conn
                .execute(
                    "UPDATE history SET visit_count = ?1, last_visited = ?2, title = ?3 WHERE id = ?4",
                    params![prev_count.max(visit_count), prev_ts.max(last_visited), title.trim(), id],
                )
                .map_err(|e| e.to_string())?;
            return Ok(false);
        }
        self.conn
            .execute(
                "INSERT INTO history (id, profile_id, url, title, favicon, visit_count, last_visited)
                 VALUES (?1, 'default', ?2, ?3, NULL, ?4, ?5)",
                params![Uuid::new_v4().to_string(), url.trim(), title.trim(), visit_count.max(1), last_visited],
            )
            .map_err(|e| e.to_string())?;
        Ok(true)
    }

    // -------------------------------------------------------------------------
    // Downloads, Userscripts & Extensions
    // -------------------------------------------------------------------------

    pub fn get_downloads(&self) -> Result<Vec<DownloadItem>, String> {
        let mut stmt = self
            .conn
            .prepare(
                "SELECT id, url, filename, filepath, total_bytes, received_bytes, status, started_at
                 FROM downloads ORDER BY started_at DESC LIMIT 100",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |row| {
                Ok(DownloadItem {
                    id: row.get(0)?,
                    url: row.get(1)?,
                    filename: row.get(2)?,
                    filepath: row.get(3)?,
                    total_bytes: row.get(4)?,
                    received_bytes: row.get(5)?,
                    status: row.get(6)?,
                    started_at: row.get(7)?,
                })
            })
            .map_err(|e| e.to_string())?;
        Ok(rows.filter_map(Result::ok).collect())
    }

    pub fn mark_stale_downloads_interrupted(&self) -> Result<(), String> {
        self.conn
            .execute(
                "UPDATE downloads SET status = 'interrupted' WHERE status IN ('in_progress', 'downloading')",
                [],
            )
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn get_download_by_id(&self, id: &str) -> Result<Option<DownloadItem>, String> {
        self.conn
            .query_row(
                "SELECT id, url, filename, filepath, total_bytes, received_bytes, status, started_at
                 FROM downloads WHERE id = ?1",
                params![id],
                |row| {
                    Ok(DownloadItem {
                        id: row.get(0)?,
                        url: row.get(1)?,
                        filename: row.get(2)?,
                        filepath: row.get(3)?,
                        total_bytes: row.get(4)?,
                        received_bytes: row.get(5)?,
                        status: row.get(6)?,
                        started_at: row.get(7)?,
                    })
                },
            )
            .optional()
            .map_err(|e| e.to_string())
    }

    pub fn delete_download(&self, id: &str) -> Result<(), String> {
        self.conn
            .execute("DELETE FROM downloads WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn upsert_download(&self, item: &DownloadItem) -> Result<(), String> {
        self.conn
            .execute(
                "INSERT INTO downloads (id, url, filename, filepath, total_bytes, received_bytes, status, started_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
                 ON CONFLICT(id) DO UPDATE SET
                   filename = excluded.filename,
                   filepath = excluded.filepath,
                   total_bytes = excluded.total_bytes,
                   received_bytes = excluded.received_bytes,
                   status = excluded.status",
                params![
                    item.id,
                    item.url,
                    item.filename,
                    item.filepath,
                    item.total_bytes,
                    item.received_bytes,
                    item.status,
                    item.started_at
                ],
            )
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn clear_downloads(&self) -> Result<(), String> {
        self.conn
            .execute("DELETE FROM downloads", [])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn get_userscripts(&self) -> Result<Vec<UserscriptItem>, String> {
        let mut stmt = self
            .conn
            .prepare("SELECT id, name, match_pattern, code, enabled, created_at FROM userscripts ORDER BY created_at DESC")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |row| {
                Ok(UserscriptItem {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    match_pattern: row.get(2)?,
                    code: row.get(3)?,
                    enabled: row.get::<_, i64>(4)? != 0,
                    created_at: row.get(5)?,
                })
            })
            .map_err(|e| e.to_string())?;
        Ok(rows.filter_map(Result::ok).collect())
    }

    pub fn save_userscript(
        &self,
        id: Option<&str>,
        name: &str,
        match_pattern: &str,
        code: &str,
        enabled: bool,
    ) -> Result<UserscriptItem, String> {
        let item = UserscriptItem {
            id: id
                .map(str::to_string)
                .unwrap_or_else(|| Uuid::new_v4().to_string()),
            name: name.trim().to_string(),
            match_pattern: match_pattern.trim().to_string(),
            code: code.to_string(),
            enabled,
            created_at: Utc::now().timestamp(),
        };
        self.conn
            .execute(
                "INSERT INTO userscripts (id, name, match_pattern, code, enabled, created_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6)
                 ON CONFLICT(id) DO UPDATE SET
                   name = excluded.name,
                   match_pattern = excluded.match_pattern,
                   code = excluded.code,
                   enabled = excluded.enabled",
                params![
                    item.id,
                    item.name,
                    item.match_pattern,
                    item.code,
                    if item.enabled { 1 } else { 0 },
                    item.created_at
                ],
            )
            .map_err(|e| e.to_string())?;
        Ok(item)
    }

    pub fn toggle_userscript(&self, id: &str) -> Result<bool, String> {
        let cur: i64 = self
            .conn
            .query_row("SELECT enabled FROM userscripts WHERE id = ?1", params![id], |r| r.get(0))
            .map_err(|e| e.to_string())?;
        let next = if cur == 0 { 1 } else { 0 };
        self.conn
            .execute("UPDATE userscripts SET enabled = ?1 WHERE id = ?2", params![next, id])
            .map_err(|e| e.to_string())?;
        Ok(next != 0)
    }

    pub fn delete_userscript(&self, id: &str) -> Result<(), String> {
        self.conn
            .execute("DELETE FROM userscripts WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn get_extensions(&self) -> Result<Vec<ExtensionItem>, String> {
        let mut stmt = self
            .conn
            .prepare("SELECT id, name, version, description, path, enabled, webview_ext_id, has_content_scripts, installed_at FROM extensions ORDER BY installed_at DESC")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |row| {
                Ok(ExtensionItem {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    version: row.get(2)?,
                    description: row.get(3)?,
                    path: row.get(4)?,
                    enabled: row.get::<_, i64>(5)? != 0,
                    webview_ext_id: row.get(6)?,
                    has_content_scripts: row.get::<_, i64>(7)? != 0,
                    installed_at: row.get(8)?,
                })
            })
            .map_err(|e| e.to_string())?;
        Ok(rows.filter_map(Result::ok).collect())
    }

    pub fn upsert_extension(&self, ext: &ExtensionItem) -> Result<(), String> {
        self.conn
            .execute(
                "INSERT INTO extensions (id, name, version, description, path, enabled, webview_ext_id, has_content_scripts, installed_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
                 ON CONFLICT(id) DO UPDATE SET
                   name = excluded.name,
                   version = excluded.version,
                   description = excluded.description,
                   path = excluded.path,
                   enabled = excluded.enabled,
                   webview_ext_id = COALESCE(excluded.webview_ext_id, webview_ext_id),
                   has_content_scripts = excluded.has_content_scripts",
                params![
                    ext.id,
                    ext.name,
                    ext.version,
                    ext.description,
                    ext.path,
                    if ext.enabled { 1 } else { 0 },
                    ext.webview_ext_id,
                    if ext.has_content_scripts { 1 } else { 0 },
                    ext.installed_at
                ],
            )
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn set_extension_webview_id(&self, id: &str, wv_id: &str) -> Result<(), String> {
        self.conn
            .execute(
                "UPDATE extensions SET webview_ext_id = ?1 WHERE id = ?2",
                params![wv_id, id],
            )
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn toggle_extension(&self, id: &str) -> Result<ExtensionItem, String> {
        let cur: i64 = self
            .conn
            .query_row("SELECT enabled FROM extensions WHERE id = ?1", params![id], |r| r.get(0))
            .map_err(|e| e.to_string())?;
        let next = if cur == 0 { 1 } else { 0 };
        self.conn
            .execute("UPDATE extensions SET enabled = ?1 WHERE id = ?2", params![next, id])
            .map_err(|e| e.to_string())?;
        self.get_extensions()?
            .into_iter()
            .find(|e| e.id == id)
            .ok_or_else(|| "Extension not found".to_string())
    }

    pub fn delete_extension(&self, id: &str) -> Result<Option<ExtensionItem>, String> {
        let existing = self.get_extensions()?.into_iter().find(|e| e.id == id);
        self.conn
            .execute("DELETE FROM extensions WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(existing)
    }

    // -------------------------------------------------------------------------
    // Settings, Kova Shield Whitelist / Rules, Credentials & Notes
    // -------------------------------------------------------------------------

    pub fn get_setting(&self, key: &str) -> Result<Option<String>, String> {
        self.conn
            .query_row("SELECT value FROM settings WHERE key = ?1", params![key], |r| r.get(0))
            .optional()
            .map_err(|e| e.to_string())
    }

    pub fn set_setting(&self, key: &str, value: &str) -> Result<(), String> {
        self.conn
            .execute(
                "INSERT INTO settings (key, value) VALUES (?1, ?2)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                params![key, value],
            )
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn get_all_settings(&self) -> Result<HashMap<String, String>, String> {
        let mut stmt = self
            .conn
            .prepare("SELECT key, value FROM settings")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |row| Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?)))
            .map_err(|e| e.to_string())?;
        Ok(rows.filter_map(Result::ok).collect())
    }

    pub fn get_shield_whitelist(&self) -> Result<HashSet<String>, String> {
        let mut stmt = self
            .conn
            .prepare("SELECT domain FROM shield_whitelist")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| r.get::<_, String>(0))
            .map_err(|e| e.to_string())?;
        Ok(rows.filter_map(Result::ok).collect())
    }

    pub fn add_whitelist_domain(&self, domain: &str) -> Result<(), String> {
        let clean = domain.trim().to_ascii_lowercase();
        if !clean.is_empty() {
            self.conn
                .execute(
                    "INSERT OR IGNORE INTO shield_whitelist (domain) VALUES (?1)",
                    params![clean],
                )
                .map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    pub fn remove_whitelist_domain(&self, domain: &str) -> Result<(), String> {
        let clean = domain.trim().to_ascii_lowercase();
        self.conn
            .execute("DELETE FROM shield_whitelist WHERE domain = ?1", params![clean])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn get_shield_custom_rules(&self) -> Result<Vec<String>, String> {
        let mut stmt = self
            .conn
            .prepare("SELECT rule FROM shield_custom_rules ORDER BY rule ASC")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| r.get::<_, String>(0))
            .map_err(|e| e.to_string())?;
        Ok(rows.filter_map(Result::ok).collect())
    }

    pub fn add_shield_custom_rule(&self, rule: &str) -> Result<(), String> {
        let clean = rule.trim().to_ascii_lowercase();
        if !clean.is_empty() {
            self.conn
                .execute(
                    "INSERT OR IGNORE INTO shield_custom_rules (rule) VALUES (?1)",
                    params![clean],
                )
                .map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    pub fn remove_shield_custom_rule(&self, rule: &str) -> Result<(), String> {
        let clean = rule.trim().to_ascii_lowercase();
        self.conn
            .execute("DELETE FROM shield_custom_rules WHERE rule = ?1", params![clean])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn get_search_engines(&self) -> Result<Vec<SearchEngineItem>, String> {
        let mut stmt = self
            .conn
            .prepare("SELECT id, keyword, name, url_template FROM search_engines ORDER BY name ASC")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |row| {
                Ok(SearchEngineItem {
                    id: row.get(0)?,
                    keyword: row.get(1)?,
                    name: row.get(2)?,
                    url_template: row.get(3)?,
                })
            })
            .map_err(|e| e.to_string())?;
        Ok(rows.filter_map(Result::ok).collect())
    }

    pub fn get_notes(&self) -> Result<Vec<QuickNote>, String> {
        let mut stmt = self
            .conn
            .prepare("SELECT id, title, content, updated_at FROM notes ORDER BY updated_at DESC")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |row| {
                Ok(QuickNote {
                    id: row.get(0)?,
                    title: row.get(1)?,
                    content: row.get(2)?,
                    updated_at: row.get(3)?,
                })
            })
            .map_err(|e| e.to_string())?;
        Ok(rows.filter_map(Result::ok).collect())
    }

    pub fn save_note(&self, id: Option<&str>, title: &str, content: &str) -> Result<QuickNote, String> {
        let note = QuickNote {
            id: id
                .map(str::to_string)
                .unwrap_or_else(|| Uuid::new_v4().to_string()),
            title: title.trim().to_string(),
            content: content.to_string(),
            updated_at: Utc::now().timestamp(),
        };
        self.conn
            .execute(
                "INSERT INTO notes (id, title, content, updated_at) VALUES (?1, ?2, ?3, ?4)
                 ON CONFLICT(id) DO UPDATE SET title = excluded.title, content = excluded.content, updated_at = excluded.updated_at",
                params![note.id, note.title, note.content, note.updated_at],
            )
            .map_err(|e| e.to_string())?;
        Ok(note)
    }

    pub fn delete_note(&self, id: &str) -> Result<(), String> {
        self.conn
            .execute("DELETE FROM notes WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn apply_write_batch(&self, ops: &[DbWriteOp]) -> Result<(), String> {
        if ops.is_empty() {
            return Ok(());
        }
        self.conn
            .execute_batch("BEGIN IMMEDIATE;")
            .map_err(|e| e.to_string())?;
        for op in ops {
            let res = match op {
                DbWriteOp::UpsertTab(tab) => self.upsert_tab(tab),
                DbWriteOp::DeleteTab(id) => self.delete_tab(id),
                DbWriteOp::UpdateTabPositions(ids) => self.update_tab_positions(ids),
                DbWriteOp::RecordVisit { url, title, favicon } => {
                    self.record_visit(url, title, favicon.as_deref())
                }
                DbWriteOp::SetSetting { key, value } => self.set_setting(key, value),
                DbWriteOp::UpsertDownload(item) => self.upsert_download(item),
                DbWriteOp::Flush(_) => Ok(()),
            };
            if let Err(err) = res {
                let _ = self.conn.execute_batch("ROLLBACK;");
                return Err(err);
            }
        }
        self.conn
            .execute_batch("COMMIT;")
            .map_err(|e| e.to_string())
    }
}

/// Spawns a non-blocking SQLite batch writer thread committing queued ops every 2000ms.
pub fn spawn_db_writer(db_path: PathBuf) -> mpsc::UnboundedSender<DbWriteOp> {
    let (tx, mut rx) = mpsc::unbounded_channel::<DbWriteOp>();
    std::thread::Builder::new()
        .name("kova-db-writer".to_string())
        .spawn(move || {
            let Ok(conn) = Connection::open(&db_path) else {
                return;
            };
            let _ = conn.execute_batch(
                "
                PRAGMA journal_mode = WAL;
                PRAGMA synchronous = NORMAL;
                PRAGMA foreign_keys = ON;
                PRAGMA busy_timeout = 5000;
                ",
            );
            let writer_db = Database { conn };
            let mut batch: Vec<DbWriteOp> = Vec::with_capacity(64);
            let mut last_commit = Instant::now();

            loop {
                let first = match rx.try_recv() {
                    Ok(op) => Some(op),
                    Err(mpsc::error::TryRecvError::Empty) => {
                        if !batch.is_empty() && last_commit.elapsed() >= Duration::from_millis(2000)
                        {
                            let _ = writer_db.apply_write_batch(&batch);
                            batch.clear();
                            last_commit = Instant::now();
                        }
                        std::thread::sleep(Duration::from_millis(50));
                        None
                    }
                    Err(mpsc::error::TryRecvError::Disconnected) => break,
                };

                let mut flush_senders: Vec<oneshot::Sender<()>> = Vec::new();
                if let Some(op) = first {
                    if let DbWriteOp::Flush(ack) = op {
                        flush_senders.push(ack);
                    } else {
                        batch.push(op);
                    }
                }
                while let Ok(op) = rx.try_recv() {
                    if let DbWriteOp::Flush(ack) = op {
                        flush_senders.push(ack);
                    } else {
                        batch.push(op);
                    }
                }

                if !flush_senders.is_empty()
                    || (!batch.is_empty()
                        && (batch.len() >= 128
                            || last_commit.elapsed() >= Duration::from_millis(2000)))
                {
                    if !batch.is_empty() {
                        let _ = writer_db.apply_write_batch(&batch);
                        batch.clear();
                    }
                    last_commit = Instant::now();
                    for ack in flush_senders {
                        let _ = ack.send(());
                    }
                }
            }

            if !batch.is_empty() {
                let _ = writer_db.apply_write_batch(&batch);
            }
        })
        .ok();
    tx
}
