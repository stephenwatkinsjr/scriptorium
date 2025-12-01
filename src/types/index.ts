import type { ModalHost } from './modal-host';
import type { ScriptoriumSettings } from '../Settings/settings';
// Main plugin interface for modal helpers and UI modules
/**
 * Main interface for Scriptorium plugin instance.
 * Combines ModalHost and all public members used by UI/modal helpers.
 * Implemented by ScriptoriumPlugin in main.ts.
 *
 * Members:
 * - app: Obsidian App instance
 * - settings: plugin configuration and runtime state
 * - projectFilesCache, selectedProjectFilesCache: cached file lists
 * - cacheInitialized, selectedProjectCacheInitialized: cache state flags
 * - statusBarItemEl: status bar element
 * - captureSessionStart/End: session lifecycle
 * - refreshProjectFilesCache/refreshSelectedProjectFilesCache: cache management
 * - scanProjectFiles/scanFilesForSelectedProject: file scanning
 * - getProjectFiles/getFilesForSelectedProject: file access
 * - setStatusBarText: update status bar
 * - countWordsInFile/countWordsInFiles: word counting
 * - createNewProject/createNewNote: project/note creation
 * - openSessionStartModal/openSessionEndModal/openProjectModal: UI modal triggers
 * - onload/onunload: plugin lifecycle
 * - loadSettings/saveSettings: settings persistence
 * - ensureBoolean: utility for boolean settings
 */
export interface ScriptoriumPluginInterface extends ModalHost {
	/** Obsidian App instance */
	app: import('obsidian').App;
	/** Plugin configuration and runtime state */
	settings: ScriptoriumSettings;
	/** Cached list of all project files */
	projectFilesCache: string[];
	/** Cached list of files for selected project */
	selectedProjectFilesCache: string[];
	/** True if projectFilesCache is initialized */
	cacheInitialized: boolean;
	/** True if selectedProjectFilesCache is initialized */
	selectedProjectCacheInitialized: boolean;
	/** Status bar element for plugin UI */
	statusBarItemEl: HTMLElement | null;
	/** Record session start time and update settings */
	captureSessionStart(): Promise<void>;
	/** Record session end time and update settings */
	captureSessionEnd(): Promise<void>;
	/** Refresh cached list of project files */
	refreshProjectFilesCache(): Promise<void>;
	/** Refresh cached list of files for selected project */
	refreshSelectedProjectFilesCache(selectedProject: string): Promise<void>;
	/** Scan vault for project files */
	scanProjectFiles(): Promise<string[]>;
	/** Register listeners for file changes in vault */
	registerFileChangeListener(): Promise<void>;
	/** Scan vault for files related to selected project */
	scanFilesForSelectedProject(selectedProject: string): Promise<string[]>;
	/** Get cached or refreshed list of project files */
	getProjectFiles(): Promise<string[]>;
	/** Get cached or refreshed list of files for selected project */
	getFilesForSelectedProject(selectedProject: string): Promise<string[]>;
	/** Update status bar text */
	setStatusBarText(text: string): void;
	/** Count words in a single file */
	countWordsInFile(filePath: string): Promise<number>;
	/** Count words in multiple files */
	countWordsInFiles(filePaths: string[]): Promise<number>;
	/** Create a new project note */
	createNewProject(title: string, projectType: string, tags: string[]): Promise<void>;
	/** Open modal to start a writing session */
	openSessionStartModal(): void;
	/** Convert ISO date to local date/time string */
	getLocalDateTime(isoDate: Date): Promise<String>;
	/** Open modal to end a writing session */
	openSessionEndModal(): Promise<void>;
	/** Open modal to create a new writing project */
	openProjectModal(): void;
	/** Create a new note in the vault */
	createNewNote(fileName: string, fileContent: string): Promise<void>;
	/** Plugin onload lifecycle method */
	onload(): Promise<void>;
	/** Plugin onunload lifecycle method */
	onunload(): void;
	/** Load plugin settings from disk */
	loadSettings(): Promise<void>;
	/** Save plugin settings to disk */
	saveSettings(): Promise<void>;
	/** Utility to ensure a value is boolean, with fallback */
	ensureBoolean(value: boolean | undefined, fallback?: boolean): boolean;
}
/**
 * ProjectType: writing project type definition.
 * Includes name, description, and word count range.
 */
export type { ProjectType } from '../Settings/settings';

/**
 * ScriptoriumSettings: main plugin settings interface.
 * Contains all configuration and runtime state for Scriptorium.
 */
export type { ScriptoriumSettings } from '../Settings/settings';

/**
 * ModalHost: minimal plugin surface required by modal UI classes.
 * Used to decouple modal code from full plugin implementation.
 */
export type { ModalHost } from './modal-host';

/**
 * ModalHostSettings: subset of plugin settings used by modals.
 */
export type { ModalHostSettings } from './modal-host';

/**
 * ProjectTypeSmall: lightweight project type for modal UI.
 */
export type { ProjectTypeSmall } from './modal-host';

/**
 * ScriptoriumSettingTab: plugin settings tab class for Obsidian UI.
 */
export { ScriptoriumSettingTab } from '../Settings/settings';

/**
 * Default plugin settings and constants.
 */
export { DEFAULT_SETTINGS, DEFAULT_ACTIVITIES, DEFAULT_PROJECT_TYPES } from '../Settings/settings';
