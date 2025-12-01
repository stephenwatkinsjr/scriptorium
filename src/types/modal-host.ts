/**
 * ProjectTypeSmall: lightweight project type for modal UI.
 * Used for dropdowns and quick selection in modals.
 */
export interface ProjectTypeSmall {
    name: string;
    typeDescription?: string;
    minWords?: number;
    maxWords?: number;
}

/**
 * ModalHostSettings: subset of plugin settings used by modals.
 * Includes activity types, project types, and word count info.
 */
export interface ModalHostSettings {
    activityTypes: string[];
    projectsFolderPath?: string;
    projectTypes: ProjectTypeSmall[];
    wordCountStart?: number;
    wordCountEnd?: number;
}

/**
 * ModalHost: minimal plugin surface required by modal UI classes.
 * Used to decouple modal code from full plugin implementation.
 * Provides settings and essential project/note management methods.
 */
export interface ModalHost {
    settings: ModalHostSettings;
    getProjectFiles(): Promise<string[]>;
    createNewProject(title: string, projectType: string, tags: string[]): Promise<void>;
    refreshProjectFilesCache(): Promise<void>;
}
