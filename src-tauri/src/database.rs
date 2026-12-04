use std::collections::HashMap;
use std::fs;
use std::path::Path;

use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension};
use uuid::Uuid;

use crate::models::{
    BookmarkItem, CredentialItem, DownloadItem, ExtensionItem, HistoryItem, PrivacyStat, Profile,
    ReadingListItem, SearchEngineItem, TabGroup, TabRecord, UserscriptItem,
};

pub struct Database {
    conn: Connection,
}

#[allow(dead_code)]
impl Database {
    pub fn open(db_path: &Path) -> Result<Self, String> {
        if let Some(parent) = db_path.parent() {
            fs::create_dir_all(parent).map_err(|e| format!("Failed to create db directory: {e}"))?;
        }

        let conn =
            Connection::open(db_path).map_err(|e| format!("Failed to open SQLite database: {e}"))?;

        conn.execute_batch(
            "
            PRAGMA journal_mode=WAL;
            PRAGMA synchronous=NORMAL;
            PRAGMA foreign_keys=ON;
            PRAGMA busy_timeout=5000;
            ",
        )
        .map_err(|e| format!("Failed to set SQLite PRAGMAs: {e}"))?;

        let db = Self { conn };
        db.init_schema()?;
        db.seed_defaults()?;
        Ok(db)
    }

    fn init_schema(&self) -> Result<(), String> {
        self.conn
            .execute_batch(
                "
                CREATE TABLE IF NOT EXISTS profiles (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    color TEXT NOT NULL,
                    icon TEXT NOT NULL,
                    is_default INTEGER NOT NULL DEFAULT 0,
                    created_at INTEGER NOT NULL
                );

                CREATE TABLE IF NOT EXISTS tab_groups (
                    id TEXT PRIMARY KEY,
                    profile_id TEXT NOT NULL,
                    name TEXT NOT NULL,
                    color TEXT NOT NULL,
                    position INTEGER NOT NULL DEFAULT 0,
                    FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS tabs (
                    id TEXT PRIMARY KEY,
                    group_id TEXT,
                    profile_id TEXT NOT NULL,
                    url TEXT NOT NULL,
                    title TEXT NOT NULL,
                    favicon TEXT,
                    is_pinned INTEGER NOT NULL DEFAULT 0,
                    is_private INTEGER NOT NULL DEFAULT 0,
                    position INTEGER NOT NULL DEFAULT 0,
                    last_accessed INTEGER NOT NULL,
                    FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS history (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    profile_id TEXT NOT NULL,
                    url TEXT NOT NULL,
                    title TEXT NOT NULL,
                    favicon TEXT,
                    visit_count INTEGER NOT NULL DEFAULT 1,
                    last_visited INTEGER NOT NULL,
                    FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS bookmarks (
                    id TEXT PRIMARY KEY,
                    parent_id TEXT,
                    title TEXT NOT NULL,
                    url TEXT,
                    favicon TEXT,
                    is_folder INTEGER NOT NULL DEFAULT 0,
                    position INTEGER NOT NULL DEFAULT 0,
                    created_at INTEGER NOT NULL
                );

                CREATE TABLE IF NOT EXISTS reading_list (
                    id TEXT PRIMARY KEY,
                    url TEXT NOT NULL,
                    title TEXT NOT NULL,
                    excerpt TEXT,
                    favicon TEXT,
                    is_read INTEGER NOT NULL DEFAULT 0,
                    saved_at INTEGER NOT NULL
                );

                CREATE TABLE IF NOT EXISTS downloads (
                    id TEXT PRIMARY KEY,
                    url TEXT NOT NULL,
                    filename TEXT NOT NULL,
                    filepath TEXT NOT NULL,
                    total_bytes INTEGER NOT NULL DEFAULT 0,
                    received_bytes INTEGER NOT NULL DEFAULT 0,
                    status TEXT NOT NULL,
                    started_at INTEGER NOT NULL
                );

                CREATE TABLE IF NOT EXISTS userscripts (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    match_pattern TEXT NOT NULL,
                    code TEXT NOT NULL,
                    enabled INTEGER NOT NULL DEFAULT 1,
                    created_at INTEGER NOT NULL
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
                    installed_at INTEGER NOT NULL
                );

                CREATE TABLE IF NOT EXISTS privacy_stats (
                    domain TEXT PRIMARY KEY,
                    blocked_count INTEGER NOT NULL DEFAULT 0,
                    last_blocked_at INTEGER NOT NULL
                );

                CREATE TABLE IF NOT EXISTS settings (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS favicons (
                    url_key TEXT PRIMARY KEY,
                    data_url TEXT NOT NULL,
                    updated_at INTEGER NOT NULL
                );

                CREATE TABLE IF NOT EXISTS search_engines (
                    keyword TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    url_template TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS autofill_entries (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    name TEXT NOT NULL,
                    value TEXT NOT NULL,
                    count INTEGER NOT NULL DEFAULT 1,
                    UNIQUE(name, value)
                );

                CREATE TABLE IF NOT EXISTS site_zooms (
                    host TEXT PRIMARY KEY,
                    zoom_level REAL NOT NULL
                );

                CREATE TABLE IF NOT EXISTS credentials (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    url TEXT NOT NULL,
                    username TEXT NOT NULL,
                    password TEXT NOT NULL,
                    note TEXT,
                    created_at INTEGER NOT NULL
                );

                CREATE INDEX IF NOT EXISTS idx_history_profile_visited
                    ON history (profile_id, last_visited DESC);
                CREATE INDEX IF NOT EXISTS idx_history_url
                    ON history (profile_id, url);
                CREATE INDEX IF NOT EXISTS idx_tabs_profile
                    ON tabs (profile_id, position);
                CREATE INDEX IF NOT EXISTS idx_bookmarks_parent
                    ON bookmarks (parent_id, position);
                ",
            )
            .map_err(|e| format!("Failed to initialize SQLite schema: {e}"))?;

        Ok(())
    }

    fn seed_defaults(&self) -> Result<(), String> {
        let now = Utc::now().timestamp();

        let profile_count: i64 = self
            .conn
            .query_row("SELECT COUNT(*) FROM profiles", [], |row| row.get(0))
            .map_err(|e| e.to_string())?;

        if profile_count == 0 {
            self.conn
                .execute(
                    "INSERT INTO profiles (id, name, color, icon, is_default, created_at)
                     VALUES (?1, ?2, ?3, ?4, 1, ?5)",
                    params!["default", "Personal", "#007AFF", "person", now],
                )
                .map_err(|e| e.to_string())?;
        }

        let bookmark_count: i64 = self
            .conn
            .query_row("SELECT COUNT(*) FROM bookmarks", [], |row| row.get(0))
            .map_err(|e| e.to_string())?;

        if bookmark_count == 0 {
            let favorites_folder_id = "favorites";
            self.conn
                .execute(
                    "INSERT INTO bookmarks (id, parent_id, title, url, favicon, is_folder, position, created_at)
                     VALUES (?1, NULL, 'Favorites', NULL, NULL, 1, 0, ?2)",
                    params![favorites_folder_id, now],
                )
                .map_err(|e| e.to_string())?;

            let starter_bookmarks = [
                ("fav-apple", "Apple", "https://www.apple.com"),
                ("fav-icloud", "iCloud", "https://www.icloud.com"),
                ("fav-google", "Google", "https://www.google.com"),
                ("fav-youtube", "YouTube", "https://www.youtube.com"),
                ("fav-github", "GitHub", "https://github.com"),
                ("fav-wikipedia", "Wikipedia", "https://www.wikipedia.org"),
            ];

            for (pos, (id, title, url)) in starter_bookmarks.iter().enumerate() {
                self.conn
                    .execute(
                        "INSERT INTO bookmarks (id, parent_id, title, url, favicon, is_folder, position, created_at)
                         VALUES (?1, ?2, ?3, ?4, NULL, 0, ?5, ?6)",
                        params![id, favorites_folder_id, title, url, pos as i64, now],
                    )
                    .map_err(|e| e.to_string())?;
            }
        }

        let settings_count: i64 = self
            .conn
            .query_row("SELECT COUNT(*) FROM settings", [], |row| row.get(0))
            .map_err(|e| e.to_string())?;

        if settings_count == 0 {
            let defaults = [
                ("theme", "system"),
                ("vibrancyMode", "acrylic"),
                ("tabLayout", "separate"),
                ("searchEngine", "google"),
                ("adblockEnabled", "true"),
                ("doNotTrack", "true"),
                ("startPageWallpaper", "sequoia-sunrise"),
                ("showFavorites", "true"),
                ("showFrequentlyVisited", "true"),
                ("showPrivacyReport", "true"),
                ("showReadingList", "true"),
            ];
            for (k, v) in defaults {
                self.conn
                    .execute(
                        "INSERT OR IGNORE INTO settings (key, value) VALUES (?1, ?2)",
                        params![k, v],
                    )
                    .map_err(|e| e.to_string())?;
            }
        }

        Ok(())
    }

    // -------------------------------------------------------------------------
    // Profiles
    // -------------------------------------------------------------------------

    pub fn get_profiles(&self) -> Result<Vec<Profile>, String> {
        let mut stmt = self
            .conn
            .prepare(
                "SELECT id, name, color, icon, is_default, created_at
                 FROM profiles ORDER BY is_default DESC, created_at ASC",
            )
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map([], |row| {
                Ok(Profile {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    color: row.get(2)?,
                    icon: row.get(3)?,
                    is_default: row.get::<_, i64>(4)? != 0,
                    created_at: row.get(5)?,
                })
            })
            .map_err(|e| e.to_string())?;

        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())
    }

    pub fn create_profile(&self, name: &str, color: &str, icon: &str) -> Result<Profile, String> {
        let id = Uuid::new_v4().to_string();
        let now = Utc::now().timestamp();
        self.conn
            .execute(
                "INSERT INTO profiles (id, name, color, icon, is_default, created_at)
                 VALUES (?1, ?2, ?3, ?4, 0, ?5)",
                params![id, name, color, icon, now],
            )
            .map_err(|e| e.to_string())?;

        Ok(Profile {
            id,
            name: name.to_string(),
            color: color.to_string(),
            icon: icon.to_string(),
            is_default: false,
            created_at: now,
        })
    }

    pub fn delete_profile(&self, id: &str) -> Result<(), String> {
        let is_default: Option<i64> = self
            .conn
            .query_row(
                "SELECT is_default FROM profiles WHERE id = ?1",
                params![id],
                |row| row.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?;

        if is_default == Some(1) {
            return Err("Cannot delete the default profile".to_string());
        }

        self.conn
            .execute("DELETE FROM profiles WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    // -------------------------------------------------------------------------
    // Tab Groups
    // -------------------------------------------------------------------------

    pub fn get_tab_groups(&self, profile_id: &str) -> Result<Vec<TabGroup>, String> {
        let mut stmt = self
            .conn
            .prepare(
                "SELECT id, profile_id, name, color, position
                 FROM tab_groups WHERE profile_id = ?1 ORDER BY position ASC",
            )
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map(params![profile_id], |row| {
                Ok(TabGroup {
                    id: row.get(0)?,
                    profile_id: row.get(1)?,
                    name: row.get(2)?,
                    color: row.get(3)?,
                    position: row.get(4)?,
                })
            })
            .map_err(|e| e.to_string())?;

        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())
    }

    pub fn create_tab_group(
        &self,
        profile_id: &str,
        name: &str,
        color: &str,
    ) -> Result<TabGroup, String> {
        let id = Uuid::new_v4().to_string();
        let next_pos: i64 = self
            .conn
            .query_row(
                "SELECT COALESCE(MAX(position), -1) + 1 FROM tab_groups WHERE profile_id = ?1",
                params![profile_id],
                |row| row.get(0),
            )
            .map_err(|e| e.to_string())?;

        self.conn
            .execute(
                "INSERT INTO tab_groups (id, profile_id, name, color, position)
                 VALUES (?1, ?2, ?3, ?4, ?5)",
                params![id, profile_id, name, color, next_pos],
            )
            .map_err(|e| e.to_string())?;

        Ok(TabGroup {
            id,
            profile_id: profile_id.to_string(),
            name: name.to_string(),
            color: color.to_string(),
            position: next_pos,
        })
    }

    pub fn rename_tab_group(&self, id: &str, name: &str) -> Result<(), String> {
        self.conn
            .execute(
                "UPDATE tab_groups SET name = ?1 WHERE id = ?2",
                params![name, id],
            )
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn delete_tab_group(&self, id: &str) -> Result<(), String> {
        self.conn
            .execute(
                "UPDATE tabs SET group_id = NULL WHERE group_id = ?1",
                params![id],
            )
            .map_err(|e| e.to_string())?;
        self.conn
            .execute("DELETE FROM tab_groups WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    // -------------------------------------------------------------------------
    // Tabs
    // -------------------------------------------------------------------------

    pub fn get_tabs(&self, profile_id: &str) -> Result<Vec<TabRecord>, String> {
        let mut stmt = self
            .conn
            .prepare(
                "SELECT id, group_id, profile_id, url, title, favicon, is_pinned, is_private, position, last_accessed
                 FROM tabs WHERE profile_id = ?1 AND is_private = 0 ORDER BY is_pinned DESC, position ASC",
            )
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map(params![profile_id], |row| {
                let url: String = row.get(3)?;
                let is_secure = url.starts_with("https://") || url.starts_with("sequoia://");
                Ok(TabRecord {
                    id: row.get(0)?,
                    group_id: row.get(1)?,
                    profile_id: row.get(2)?,
                    url,
                    title: row.get(4)?,
                    favicon: row.get(5)?,
                    is_pinned: row.get::<_, i64>(6)? != 0,
                    is_private: row.get::<_, i64>(7)? != 0,
                    is_muted: false,
                    is_loading: false,
                    can_go_back: false,
                    can_go_forward: false,
                    is_secure,
                    theme_color: None,
                    zoom_level: 1.0,
                    position: row.get(8)?,
                    last_accessed: row.get(9)?,
                    is_sleeping: false,
                    scroll_y: 0.0,
                    is_playing_audio: false,
                    blocked_count: 0,
                })
            })
            .map_err(|e| e.to_string())?;

        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())
    }

    pub fn upsert_tab(&self, tab: &TabRecord) -> Result<(), String> {
        if tab.is_private {
            return Ok(());
        }
        self.conn
            .execute(
                "INSERT INTO tabs (id, group_id, profile_id, url, title, favicon, is_pinned, is_private, position, last_accessed)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 0, ?8, ?9)
                 ON CONFLICT(id) DO UPDATE SET
                   group_id = excluded.group_id,
                   url = excluded.url,
                   title = excluded.title,
                   favicon = excluded.favicon,
                   is_pinned = excluded.is_pinned,
                   position = excluded.position,
                   last_accessed = excluded.last_accessed",
                params![
                    tab.id,
                    tab.group_id,
                    tab.profile_id,
                    tab.url,
                    tab.title,
                    tab.favicon,
                    if tab.is_pinned { 1 } else { 0 },
                    tab.position,
                    tab.last_accessed
                ],
            )
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn delete_tab(&self, id: &str) -> Result<(), String> {
        self.conn
            .execute("DELETE FROM tabs WHERE id = ?1", params![id])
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

    // -------------------------------------------------------------------------
    // History
    // -------------------------------------------------------------------------

    pub fn record_visit(
        &self,
        profile_id: &str,
        url: &str,
        title: &str,
        favicon: Option<&str>,
    ) -> Result<(), String> {
        if url.starts_with("sequoia://") {
            return Ok(());
        }
        let now = Utc::now().timestamp();
        let existing_id: Option<i64> = self
            .conn
            .query_row(
                "SELECT id FROM history WHERE profile_id = ?1 AND url = ?2 LIMIT 1",
                params![profile_id, url],
                |row| row.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?;

        if let Some(id) = existing_id {
            self.conn
                .execute(
                    "UPDATE history
                     SET title = ?1,
                         favicon = COALESCE(?2, favicon),
                         visit_count = visit_count + 1,
                         last_visited = ?3
                     WHERE id = ?4",
                    params![title, favicon, now, id],
                )
                .map_err(|e| e.to_string())?;
        } else {
            self.conn
                .execute(
                    "INSERT INTO history (profile_id, url, title, favicon, visit_count, last_visited)
                     VALUES (?1, ?2, ?3, ?4, 1, ?5)",
                    params![profile_id, url, title, favicon, now],
                )
                .map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    pub fn get_history(&self, profile_id: &str, limit: i64) -> Result<Vec<HistoryItem>, String> {
        let mut stmt = self
            .conn
            .prepare(
                "SELECT id, profile_id, url, title, favicon, visit_count, last_visited
                 FROM history WHERE profile_id = ?1 ORDER BY last_visited DESC LIMIT ?2",
            )
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map(params![profile_id, limit], |row| {
                Ok(HistoryItem {
                    id: row.get(0)?,
                    profile_id: row.get(1)?,
                    url: row.get(2)?,
                    title: row.get(3)?,
                    favicon: row.get(4)?,
                    visit_count: row.get(5)?,
                    last_visited: row.get(6)?,
                })
            })
            .map_err(|e| e.to_string())?;

        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())
    }

    pub fn search_history(
        &self,
        profile_id: &str,
        query: &str,
        limit: i64,
    ) -> Result<Vec<HistoryItem>, String> {
        let pattern = format!("%{query}%");
        let mut stmt = self
            .conn
            .prepare(
                "SELECT id, profile_id, url, title, favicon, visit_count, last_visited
                 FROM history
                 WHERE profile_id = ?1 AND (url LIKE ?2 OR title LIKE ?2)
                 ORDER BY visit_count DESC, last_visited DESC
                 LIMIT ?3",
            )
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map(params![profile_id, pattern, limit], |row| {
                Ok(HistoryItem {
                    id: row.get(0)?,
                    profile_id: row.get(1)?,
                    url: row.get(2)?,
                    title: row.get(3)?,
                    favicon: row.get(4)?,
                    visit_count: row.get(5)?,
                    last_visited: row.get(6)?,
                })
            })
            .map_err(|e| e.to_string())?;

        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())
    }

    pub fn get_frequently_visited(
        &self,
        profile_id: &str,
        limit: i64,
    ) -> Result<Vec<HistoryItem>, String> {
        let mut stmt = self
            .conn
            .prepare(
                "SELECT id, profile_id, url, title, favicon, visit_count, last_visited
                 FROM history WHERE profile_id = ?1
                 ORDER BY visit_count DESC, last_visited DESC LIMIT ?2",
            )
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map(params![profile_id, limit], |row| {
                Ok(HistoryItem {
                    id: row.get(0)?,
                    profile_id: row.get(1)?,
                    url: row.get(2)?,
                    title: row.get(3)?,
                    favicon: row.get(4)?,
                    visit_count: row.get(5)?,
                    last_visited: row.get(6)?,
                })
            })
            .map_err(|e| e.to_string())?;

        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())
    }

    pub fn clear_history(&self, profile_id: &str) -> Result<(), String> {
        self.conn
            .execute("DELETE FROM history WHERE profile_id = ?1", params![profile_id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    // -------------------------------------------------------------------------
    // Bookmarks
    // -------------------------------------------------------------------------

    pub fn get_bookmarks(&self) -> Result<Vec<BookmarkItem>, String> {
        let mut stmt = self
            .conn
            .prepare(
                "SELECT id, parent_id, title, url, favicon, is_folder, position, created_at
                 FROM bookmarks ORDER BY is_folder DESC, position ASC, created_at ASC",
            )
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map([], |row| {
                Ok(BookmarkItem {
                    id: row.get(0)?,
                    parent_id: row.get(1)?,
                    title: row.get(2)?,
                    url: row.get(3)?,
                    favicon: row.get(4)?,
                    is_folder: row.get::<_, i64>(5)? != 0,
                    position: row.get(6)?,
                    created_at: row.get(7)?,
                })
            })
            .map_err(|e| e.to_string())?;

        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())
    }

    pub fn add_bookmark(
        &self,
        parent_id: Option<&str>,
        title: &str,
        url: Option<&str>,
        favicon: Option<&str>,
        is_folder: bool,
    ) -> Result<BookmarkItem, String> {
        let id = Uuid::new_v4().to_string();
        let now = Utc::now().timestamp();
        let next_pos: i64 = self
            .conn
            .query_row(
                "SELECT COALESCE(MAX(position), -1) + 1 FROM bookmarks WHERE parent_id IS ?1",
                params![parent_id],
                |row| row.get(0),
            )
            .map_err(|e| e.to_string())?;

        self.conn
            .execute(
                "INSERT INTO bookmarks (id, parent_id, title, url, favicon, is_folder, position, created_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                params![
                    id,
                    parent_id,
                    title,
                    url,
                    favicon,
                    if is_folder { 1 } else { 0 },
                    next_pos,
                    now
                ],
            )
            .map_err(|e| e.to_string())?;

        Ok(BookmarkItem {
            id,
            parent_id: parent_id.map(str::to_string),
            title: title.to_string(),
            url: url.map(str::to_string),
            favicon: favicon.map(str::to_string),
            is_folder,
            position: next_pos,
            created_at: now,
        })
    }

    pub fn delete_bookmark(&self, id: &str) -> Result<(), String> {
        self.conn
            .execute("DELETE FROM bookmarks WHERE parent_id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        self.conn
            .execute("DELETE FROM bookmarks WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn search_bookmarks(&self, query: &str, limit: i64) -> Result<Vec<BookmarkItem>, String> {
        let pattern = format!("%{query}%");
        let mut stmt = self
            .conn
            .prepare(
                "SELECT id, parent_id, title, url, favicon, is_folder, position, created_at
                 FROM bookmarks
                 WHERE is_folder = 0 AND (title LIKE ?1 OR url LIKE ?1)
                 ORDER BY created_at DESC LIMIT ?2",
            )
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map(params![pattern, limit], |row| {
                Ok(BookmarkItem {
                    id: row.get(0)?,
                    parent_id: row.get(1)?,
                    title: row.get(2)?,
                    url: row.get(3)?,
                    favicon: row.get(4)?,
                    is_folder: row.get::<_, i64>(5)? != 0,
                    position: row.get(6)?,
                    created_at: row.get(7)?,
                })
            })
            .map_err(|e| e.to_string())?;

        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())
    }

    // -------------------------------------------------------------------------
    // Reading List
    // -------------------------------------------------------------------------

    pub fn get_reading_list(&self) -> Result<Vec<ReadingListItem>, String> {
        let mut stmt = self
            .conn
            .prepare(
                "SELECT id, url, title, excerpt, favicon, is_read, saved_at
                 FROM reading_list ORDER BY is_read ASC, saved_at DESC",
            )
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map([], |row| {
                Ok(ReadingListItem {
                    id: row.get(0)?,
                    url: row.get(1)?,
                    title: row.get(2)?,
                    excerpt: row.get(3)?,
                    favicon: row.get(4)?,
                    is_read: row.get::<_, i64>(5)? != 0,
                    saved_at: row.get(6)?,
                })
            })
            .map_err(|e| e.to_string())?;

        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())
    }

    pub fn add_to_reading_list(
        &self,
        url: &str,
        title: &str,
        excerpt: Option<&str>,
        favicon: Option<&str>,
    ) -> Result<ReadingListItem, String> {
        let id = Uuid::new_v4().to_string();
        let now = Utc::now().timestamp();
        self.conn
            .execute(
                "INSERT INTO reading_list (id, url, title, excerpt, favicon, is_read, saved_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, 0, ?6)",
                params![id, url, title, excerpt, favicon, now],
            )
            .map_err(|e| e.to_string())?;

        Ok(ReadingListItem {
            id,
            url: url.to_string(),
            title: title.to_string(),
            excerpt: excerpt.map(str::to_string),
            favicon: favicon.map(str::to_string),
            is_read: false,
            saved_at: now,
        })
    }

    pub fn toggle_reading_list_read(&self, id: &str) -> Result<bool, String> {
        self.conn
            .execute(
                "UPDATE reading_list SET is_read = CASE WHEN is_read = 0 THEN 1 ELSE 0 END WHERE id = ?1",
                params![id],
            )
            .map_err(|e| e.to_string())?;

        let is_read: i64 = self
            .conn
            .query_row(
                "SELECT is_read FROM reading_list WHERE id = ?1",
                params![id],
                |row| row.get(0),
            )
            .map_err(|e| e.to_string())?;

        Ok(is_read != 0)
    }

    pub fn delete_reading_list_item(&self, id: &str) -> Result<(), String> {
        self.conn
            .execute("DELETE FROM reading_list WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    // -------------------------------------------------------------------------
    // Downloads
    // -------------------------------------------------------------------------

    pub fn get_downloads(&self) -> Result<Vec<DownloadItem>, String> {
        let mut stmt = self
            .conn
            .prepare(
                "SELECT id, url, filename, filepath, total_bytes, received_bytes, status, started_at
                 FROM downloads ORDER BY started_at DESC",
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

        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())
    }

    pub fn upsert_download(&self, item: &DownloadItem) -> Result<(), String> {
        self.conn
            .execute(
                "INSERT INTO downloads (id, url, filename, filepath, total_bytes, received_bytes, status, started_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
                 ON CONFLICT(id) DO UPDATE SET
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

    // -------------------------------------------------------------------------
    // Userscripts
    // -------------------------------------------------------------------------

    pub fn get_userscripts(&self) -> Result<Vec<UserscriptItem>, String> {
        let mut stmt = self
            .conn
            .prepare(
                "SELECT id, name, match_pattern, code, enabled, created_at
                 FROM userscripts ORDER BY created_at DESC",
            )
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

        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())
    }

    pub fn save_userscript(
        &self,
        id: Option<&str>,
        name: &str,
        match_pattern: &str,
        code: &str,
        enabled: bool,
    ) -> Result<UserscriptItem, String> {
        let script_id = id.map(str::to_string).unwrap_or_else(|| Uuid::new_v4().to_string());
        let now = Utc::now().timestamp();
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
                    script_id,
                    name,
                    match_pattern,
                    code,
                    if enabled { 1 } else { 0 },
                    now
                ],
            )
            .map_err(|e| e.to_string())?;

        Ok(UserscriptItem {
            id: script_id,
            name: name.to_string(),
            match_pattern: match_pattern.to_string(),
            code: code.to_string(),
            enabled,
            created_at: now,
        })
    }

    pub fn toggle_userscript(&self, id: &str) -> Result<bool, String> {
        self.conn
            .execute(
                "UPDATE userscripts SET enabled = CASE WHEN enabled = 0 THEN 1 ELSE 0 END WHERE id = ?1",
                params![id],
            )
            .map_err(|e| e.to_string())?;

        let enabled: i64 = self
            .conn
            .query_row(
                "SELECT enabled FROM userscripts WHERE id = ?1",
                params![id],
                |row| row.get(0),
            )
            .map_err(|e| e.to_string())?;

        Ok(enabled != 0)
    }

    pub fn delete_userscript(&self, id: &str) -> Result<(), String> {
        self.conn
            .execute("DELETE FROM userscripts WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    // -------------------------------------------------------------------------
    // Privacy Stats
    // -------------------------------------------------------------------------

    pub fn increment_blocked_domain(&self, domain: &str) -> Result<(), String> {
        let now = Utc::now().timestamp();
        self.conn
            .execute(
                "INSERT INTO privacy_stats (domain, blocked_count, last_blocked_at)
                 VALUES (?1, 1, ?2)
                 ON CONFLICT(domain) DO UPDATE SET
                   blocked_count = blocked_count + 1,
                   last_blocked_at = excluded.last_blocked_at",
                params![domain, now],
            )
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn get_privacy_stats(&self) -> Result<Vec<PrivacyStat>, String> {
        let mut stmt = self
            .conn
            .prepare(
                "SELECT domain, blocked_count, last_blocked_at
                 FROM privacy_stats ORDER BY blocked_count DESC, last_blocked_at DESC",
            )
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map([], |row| {
                Ok(PrivacyStat {
                    domain: row.get(0)?,
                    blocked_count: row.get(1)?,
                    last_blocked_at: row.get(2)?,
                })
            })
            .map_err(|e| e.to_string())?;

        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())
    }

    pub fn clear_privacy_stats(&self) -> Result<(), String> {
        self.conn
            .execute("DELETE FROM privacy_stats", [])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    // -------------------------------------------------------------------------
    // Settings
    // -------------------------------------------------------------------------

    pub fn get_all_settings(&self) -> Result<HashMap<String, String>, String> {
        let mut stmt = self
            .conn
            .prepare("SELECT key, value FROM settings")
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map([], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
            })
            .map_err(|e| e.to_string())?;

        let mut map = HashMap::new();
        for entry in rows {
            let (k, v) = entry.map_err(|e| e.to_string())?;
            map.insert(k, v);
        }
        Ok(map)
    }

    pub fn get_setting(&self, key: &str) -> Result<Option<String>, String> {
        self.conn
            .query_row(
                "SELECT value FROM settings WHERE key = ?1",
                params![key],
                |row| row.get(0),
            )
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

    // -------------------------------------------------------------------------
    // Migration Support: Favicons, Search Engines, Autofill, Zooms & Credentials
    // -------------------------------------------------------------------------

    pub fn get_or_create_profile(
        &self,
        name: &str,
        color: &str,
        icon: &str,
    ) -> Result<Profile, String> {
        if let Some(existing) = self
            .get_profiles()?
            .into_iter()
            .find(|p| p.name.eq_ignore_ascii_case(name))
        {
            return Ok(existing);
        }
        self.create_profile(name, color, icon)
    }

    pub fn bookmark_exists(&self, parent_id: Option<&str>, url: &str) -> Result<bool, String> {
        let count: i64 = self
            .conn
            .query_row(
                "SELECT COUNT(*) FROM bookmarks WHERE parent_id IS ?1 AND url = ?2",
                params![parent_id, url],
                |row| row.get(0),
            )
            .map_err(|e| e.to_string())?;
        Ok(count > 0)
    }

    pub fn ensure_bookmark_folder(
        &self,
        parent_id: Option<&str>,
        title: &str,
    ) -> Result<BookmarkItem, String> {
        let existing_id: Option<String> = self
            .conn
            .query_row(
                "SELECT id FROM bookmarks WHERE is_folder = 1 AND parent_id IS ?1 AND title = ?2 LIMIT 1",
                params![parent_id, title],
                |row| row.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?;

        if let Some(id) = existing_id {
            return Ok(BookmarkItem {
                id,
                parent_id: parent_id.map(str::to_string),
                title: title.to_string(),
                url: None,
                favicon: None,
                is_folder: true,
                position: 0,
                created_at: Utc::now().timestamp(),
            });
        }

        self.add_bookmark(parent_id, title, None, None, true)
    }

    pub fn upsert_history_entry(
        &self,
        profile_id: &str,
        url: &str,
        title: &str,
        favicon: Option<&str>,
        visit_count: i64,
        last_visited: i64,
    ) -> Result<(), String> {
        if url.starts_with("sequoia://") || url.starts_with("chrome://") || url.starts_with("brave://") {
            return Ok(());
        }
        let existing_id: Option<i64> = self
            .conn
            .query_row(
                "SELECT id FROM history WHERE profile_id = ?1 AND url = ?2 LIMIT 1",
                params![profile_id, url],
                |row| row.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?;

        if let Some(id) = existing_id {
            self.conn
                .execute(
                    "UPDATE history
                     SET title = CASE WHEN length(?1) > 0 THEN ?1 ELSE title END,
                         favicon = COALESCE(?2, favicon),
                         visit_count = MAX(visit_count, ?3),
                         last_visited = MAX(last_visited, ?4)
                     WHERE id = ?5",
                    params![title, favicon, visit_count.max(1), last_visited, id],
                )
                .map_err(|e| e.to_string())?;
        } else {
            self.conn
                .execute(
                    "INSERT INTO history (profile_id, url, title, favicon, visit_count, last_visited)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                    params![profile_id, url, title, favicon, visit_count.max(1), last_visited],
                )
                .map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    pub fn upsert_favicon(&self, url_key: &str, data_url: &str) -> Result<(), String> {
        let now = Utc::now().timestamp();
        self.conn
            .execute(
                "INSERT INTO favicons (url_key, data_url, updated_at)
                 VALUES (?1, ?2, ?3)
                 ON CONFLICT(url_key) DO UPDATE SET
                   data_url = excluded.data_url,
                   updated_at = excluded.updated_at",
                params![url_key, data_url, now],
            )
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn backfill_favicons(&self) -> Result<usize, String> {
        let updated_bm = self
            .conn
            .execute(
                "UPDATE bookmarks
                 SET favicon = (SELECT data_url FROM favicons WHERE favicons.url_key = bookmarks.url LIMIT 1)
                 WHERE favicon IS NULL AND url IS NOT NULL
                   AND EXISTS (SELECT 1 FROM favicons WHERE favicons.url_key = bookmarks.url)",
                [],
            )
            .map_err(|e| e.to_string())?;

        let updated_hist = self
            .conn
            .execute(
                "UPDATE history
                 SET favicon = (SELECT data_url FROM favicons WHERE favicons.url_key = history.url LIMIT 1)
                 WHERE favicon IS NULL
                   AND EXISTS (SELECT 1 FROM favicons WHERE favicons.url_key = history.url)",
                [],
            )
            .map_err(|e| e.to_string())?;

        Ok(updated_bm + updated_hist)
    }

    pub fn upsert_search_engine(
        &self,
        keyword: &str,
        name: &str,
        url_template: &str,
    ) -> Result<(), String> {
        self.conn
            .execute(
                "INSERT INTO search_engines (keyword, name, url_template)
                 VALUES (?1, ?2, ?3)
                 ON CONFLICT(keyword) DO UPDATE SET
                   name = excluded.name,
                   url_template = excluded.url_template",
                params![keyword, name, url_template],
            )
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn get_search_engines(&self) -> Result<Vec<SearchEngineItem>, String> {
        let mut stmt = self
            .conn
            .prepare("SELECT keyword, name, url_template FROM search_engines ORDER BY keyword ASC")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |row| {
                Ok(SearchEngineItem {
                    keyword: row.get(0)?,
                    name: row.get(1)?,
                    url_template: row.get(2)?,
                })
            })
            .map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())
    }

    pub fn upsert_autofill(&self, name: &str, value: &str, count: i64) -> Result<(), String> {
        self.conn
            .execute(
                "INSERT INTO autofill_entries (name, value, count)
                 VALUES (?1, ?2, ?3)
                 ON CONFLICT(name, value) DO UPDATE SET
                   count = MAX(autofill_entries.count, excluded.count)",
                params![name, value, count.max(1)],
            )
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn upsert_site_zoom(&self, host: &str, zoom_level: f64) -> Result<(), String> {
        self.conn
            .execute(
                "INSERT INTO site_zooms (host, zoom_level)
                 VALUES (?1, ?2)
                 ON CONFLICT(host) DO UPDATE SET zoom_level = excluded.zoom_level",
                params![host.to_ascii_lowercase(), zoom_level.clamp(0.25, 3.0)],
            )
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn get_site_zoom(&self, host: &str) -> Result<Option<f64>, String> {
        self.conn
            .query_row(
                "SELECT zoom_level FROM site_zooms WHERE host = ?1",
                params![host.to_ascii_lowercase()],
                |row| row.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())
    }

    pub fn upsert_credential(
        &self,
        name: &str,
        url: &str,
        username: &str,
        password: &str,
        note: Option<&str>,
    ) -> Result<(), String> {
        let existing_id: Option<String> = self
            .conn
            .query_row(
                "SELECT id FROM credentials WHERE url = ?1 AND username = ?2 LIMIT 1",
                params![url, username],
                |row| row.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?;

        let now = Utc::now().timestamp();
        let id = existing_id.unwrap_or_else(|| Uuid::new_v4().to_string());

        self.conn
            .execute(
                "INSERT INTO credentials (id, name, url, username, password, note, created_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
                 ON CONFLICT(id) DO UPDATE SET
                   name = excluded.name,
                   password = excluded.password,
                   note = excluded.note",
                params![id, name, url, username, password, note, now],
            )
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn get_credentials(&self) -> Result<Vec<CredentialItem>, String> {
        let mut stmt = self
            .conn
            .prepare(
                "SELECT id, name, url, username, note, created_at
                 FROM credentials ORDER BY name ASC, created_at DESC",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |row| {
                Ok(CredentialItem {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    url: row.get(2)?,
                    username: row.get(3)?,
                    note: row.get(4)?,
                    created_at: row.get(5)?,
                })
            })
            .map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())
    }

    pub fn delete_credential(&self, id: &str) -> Result<(), String> {
        self.conn
            .execute("DELETE FROM credentials WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn get_extensions(&self) -> Result<Vec<ExtensionItem>, String> {
        let mut stmt = self
            .conn
            .prepare(
                "SELECT id, name, version, description, path, enabled, webview_ext_id, has_content_scripts, installed_at
                 FROM extensions ORDER BY installed_at DESC",
            )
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
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())
    }

    pub fn upsert_extension(&self, item: &ExtensionItem) -> Result<(), String> {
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
                   webview_ext_id = COALESCE(excluded.webview_ext_id, extensions.webview_ext_id),
                   has_content_scripts = excluded.has_content_scripts",
                params![
                    item.id,
                    item.name,
                    item.version,
                    item.description,
                    item.path,
                    if item.enabled { 1 } else { 0 },
                    item.webview_ext_id,
                    if item.has_content_scripts { 1 } else { 0 },
                    item.installed_at
                ],
            )
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn set_extension_webview_id(&self, id: &str, webview_ext_id: &str) -> Result<(), String> {
        self.conn
            .execute(
                "UPDATE extensions SET webview_ext_id = ?2 WHERE id = ?1",
                params![id, webview_ext_id],
            )
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn toggle_extension(&self, id: &str) -> Result<ExtensionItem, String> {
        let mut item = self
            .conn
            .query_row(
                "SELECT id, name, version, description, path, enabled, webview_ext_id, has_content_scripts, installed_at
                 FROM extensions WHERE id = ?1",
                params![id],
                |row| {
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
                },
            )
            .map_err(|e| e.to_string())?;
        item.enabled = !item.enabled;
        self.conn
            .execute(
                "UPDATE extensions SET enabled = ?2 WHERE id = ?1",
                params![id, if item.enabled { 1 } else { 0 }],
            )
            .map_err(|e| e.to_string())?;
        Ok(item)
    }

    pub fn delete_extension(&self, id: &str) -> Result<Option<ExtensionItem>, String> {
        let existing = self
            .conn
            .query_row(
                "SELECT id, name, version, description, path, enabled, webview_ext_id, has_content_scripts, installed_at
                 FROM extensions WHERE id = ?1",
                params![id],
                |row| {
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
                },
            )
            .optional()
            .map_err(|e| e.to_string())?;
        self.conn
            .execute("DELETE FROM extensions WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(existing)
    }
}
