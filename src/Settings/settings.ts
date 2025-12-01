import { App, Editor, MarkdownView, Modal, Notice, Plugin, PluginSettingTab, Setting, TFile } from 'obsidian';
import { createBrotliCompress } from 'zlib';
import ScriptoriumPlugin from '../main';


/**
 * ProjectType: writing project type definition.
 * Includes name, description, and word count range.
 */
export interface ProjectType {
    name: string;
    typeDescription: string;
    minWords: number;
    maxWords: number;
}

// TODO: Add settings for Property Names? projectType, sessionStart, sessionEnd, activityType, wordCount, etc.
// TODO: Learn whether property names are preferred to be camelCase, or hyphenated? i.e. "projectType" vs. "project-type"

/**
 * ScriptoriumSettings: main plugin settings interface.
 * Contains all configuration and runtime state for Scriptorium.
 */
export interface ScriptoriumSettings {
    // Session settings
    sessionStart?: string;
    sessionEnd?: string;
    sessionStarted?: string;
    selectedProject: string;
    selectedSessionActivity: string;
    wordCountStart?: number;
    wordCountEnd?: number;

    // UI Settings
    activityTypes: string[];
    projectTypes: ProjectType[];
    projTypePropertyName: string;
    activityTypePropertyName: string;
    sessionStartPropertyName: string;
    sessionEndPropertyName: string;
    createDatePropertyName: string;
    linkedProjectsPropertyName: string;
    wordCountStartPropertyName: string;
    wordCountEndPropertyName: string;
    wordCountPropertyName: string;

    // Folder Path Settings
    projectsFolderPath?: string;
    sessionNotesFolderPath?: string;

    // Word Count Logic Settings
    countWordsbyLinks?: boolean;
    countWordsbyTags?: boolean;
    countWordsbyFolders?: boolean;
    countSelectedProjectFile?: boolean;


}

/**
 * DEFAULT_ACTIVITIES: default list of writing activity types.
 */
export const DEFAULT_ACTIVITIES = ['Writing', 'Editing', 'Revising', 'Researching', 'Brainstorming', 'Outlining'];
/**
 * DEFAULT_PROJECT_TYPES: default list of writing project types.
 */
export const DEFAULT_PROJECT_TYPES: ProjectType[] = [
    { name: 'Short Story', typeDescription: 'A brief fictional narrative.', minWords: 1000, maxWords: 7500 },
    { name: 'Novella', typeDescription: 'A short novel or long short story.', minWords: 7500, maxWords: 40000 },
    { name: 'Novel', typeDescription: 'A long fictional narrative.', minWords: 40000, maxWords: 200000 },
    { name: 'Poetry Collection', typeDescription: 'A compilation of poems.', minWords: 1000, maxWords: 20000 },
    { name: 'Non-Fiction Book', typeDescription: 'A factual book on a specific topic.', minWords: 20000, maxWords: 150000 },
    { name: 'Article', typeDescription: 'A short piece for magazines or journals.', minWords: 500, maxWords: 5000 },
];
/**
 * DEFAULT_SETTINGS: default plugin settings.
 */
export const DEFAULT_SETTINGS: ScriptoriumSettings = {
    // Session Setting Defaults
    sessionStart: undefined,
    sessionEnd: undefined,
    sessionStarted: 'false',
    selectedSessionActivity: '',
    selectedProject: '',
    wordCountStart: undefined,
    wordCountEnd: undefined,

    // UI Setting Defaults
    activityTypes: DEFAULT_ACTIVITIES,
    projectTypes: DEFAULT_PROJECT_TYPES,
    projTypePropertyName: 'projectType',
    activityTypePropertyName: 'activityType',
    sessionStartPropertyName: 'sessionStart',
    sessionEndPropertyName: 'sessionEnd',
    createDatePropertyName: 'createdDate',
    linkedProjectsPropertyName: 'projects',
    wordCountStartPropertyName: 'wordCountStart',
    wordCountEndPropertyName: 'wordCountEnd',
    wordCountPropertyName: 'wordCount',
    
    // Folder Path Defaults
    projectsFolderPath: 'Projects',
    sessionNotesFolderPath: 'Writing Sessions',
    
    // Word Count Logic Defaults
    countWordsbyLinks: true,
    countWordsbyTags: false,
    countWordsbyFolders: false,
    countSelectedProjectFile: false,
}

// TODO-Done: Add the ScriptoriumSettingTab class here. 
// TODO: Better/more sophisticated user experience in "Activity Types" and "Project Types" settings

/**
 * ScriptoriumSettingTab: plugin settings tab class for Obsidian UI.
 * Provides settings UI for Scriptorium plugin.
 */
export class ScriptoriumSettingTab extends PluginSettingTab {
	plugin: ScriptoriumPlugin;

	constructor(app: App, plugin: ScriptoriumPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const {containerEl} = this;

		containerEl.empty();
		// containerEl.createEl("h1", { text: "Scriptorium Settings" });

		// Text box to define writing activity types
		new Setting(containerEl)
			.setName('Writing Activity Types	')
			.setDesc('A Comma-separated list of writing activity types')
			.addText(text => {
				text
				.setPlaceholder("writing, editing, revising")
          		.setValue(this.plugin.settings.activityTypes.join(", "))
          		.onChange(async (value) => {
            		this.plugin.settings.activityTypes = value
              		.split(",")
              		.map((s) => s.trim())
              		.filter(Boolean);
				await this.plugin.saveSettings();
				})
			text.inputEl.style.width = "350px";
		});
		// Text area to define project types and word count ranges
		new Setting(containerEl)
    		.setName('Project Types')
    		.setDesc('Define project types and word count ranges (format: Name|Description|min|max, one per line)')
    		.addTextArea(text => {
				text
        			.setValue(this.plugin.settings.projectTypes.map(pt => `${pt.name}|${pt.typeDescription}|${pt.minWords}|${pt.maxWords}`).join('\n'))
        			.onChange(async (value) => {
            			this.plugin.settings.projectTypes = value
                		.split('\n')
                		.map(line => {
                    		const [name, desc, min, max] = line.split('|').map(s => s.trim());
                    		return name && desc && min && max ? { name, typeDescription: desc, minWords: Number(min), maxWords: Number(max) } : null;
                		})
                		.filter(Boolean) as ProjectType[];
            		await this.plugin.saveSettings();
				});
			// Set the width and height for better readability
			text.inputEl.style.width = "450px";
			text.inputEl.style.height = "200px";
		});
        // TODO: Add property name settings next


		
		// Header for folder path settings
		// containerEl.createEl("h3", { text: "Folder paths" });

		new Setting(containerEl).setName ('Folder paths').setHeading ();
		// Text box to define projects folder path
		new Setting(containerEl)
			.setName('Projects Folder Path')
			.setDesc('Folder path to store writing project files')
			.addText(text => {
				text
				.setPlaceholder("Projects")
		  		.setValue(this.plugin.settings.projectsFolderPath || "Projects")
		  		.onChange(async (value) => {
					this.plugin.settings.projectsFolderPath = value.trim() || "Projects";
				await this.plugin.saveSettings();
				})
			text.inputEl.style.width = "350px";
		});

		// Text box to define session notes folder path
		new Setting(containerEl)
			.setName('Session Notes Folder Path')
			.setDesc('Folder path to store writing session notes')
			.addText(text => {
				text
				.setPlaceholder("Writing Sessions")
		  		.setValue(this.plugin.settings.sessionNotesFolderPath || "Writing Sessions")
		  		.onChange(async (value) => {
					this.plugin.settings.sessionNotesFolderPath = value.trim() || "Writing Sessions";
					await this.plugin.saveSettings();
				})
			text.inputEl.style.width = "350px";
		});

		// Toggle Settings to handle countWordsbyLinks (default is true),c ountWordsbyTags (default is false), and countWordsbyFolders (default is false)
		// containerEl.createEl("h3", {text: "Project word counting logic"})
		new Setting(containerEl).setName ('Project word counting logic').setHeading ().setDesc ('At least one of these settings should be turned on for automatic counting of words by project.');
		// TODO: Add a descriptive note under the heading here: "At least one of the following settings should be set to true in order for Scriptorium to automatically count words in your currently selected writing project."
		new Setting(containerEl)
			.setName('Count Words by Links')
			.setDesc ('Count words for the current writing project for any file that links back to the original project file.')
			.addToggle(cb => {
				cb
					.setValue(this.plugin.ensureBoolean(this.plugin.settings.countWordsbyLinks, true))
					.onChange (async (value) => {
						this.plugin.settings.countWordsbyLinks = value;
						await this.plugin.saveSettings();
					})
			});
		
		new Setting(containerEl)
			.setName('Count Words by Tags')
			.setDesc('Count words for the current writing project for any file that has the current project name as a tag.')
			.addToggle(cb => {
				cb
					.setValue(this.plugin.ensureBoolean(this.plugin.settings.countWordsbyTags))
					.onChange (async (value) => {
						this.plugin.settings.countWordsbyTags = value;
						await this.plugin.saveSettings();
					})
			});

		new Setting(containerEl)
			.setName('Count Words in Folders')
			.setDesc('Count words for the current writing project for any file located in the same folder as the original project file.')
			.addToggle(cb => {
				cb
					.setValue(this.plugin.ensureBoolean(this.plugin.settings.countWordsbyFolders))
					.onChange (async (value) => {
						this.plugin.settings.countWordsbyFolders = value;
						await this.plugin.saveSettings();
					})
			});


	}
}