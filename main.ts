import { App, Editor, MarkdownView, Modal, Notice, Plugin, PluginSettingTab, Setting, TFile } from 'obsidian';
import { createBrotliCompress } from 'zlib';

interface ProjectType {
    name: string;
	typeDescription: string;
    minWords: number;
    maxWords: number;
}



interface ScriptoriumSettings {
	sessionStart?: string;
	sessionEnd?: string;
	sessionStarted?: string;
	activityTypes: string[];
	projectTypes: ProjectType[];
	selectedProject: string;
	selectedSessionActivity: string;
	wordCountStart?: number;
	wordCountEnd?: number;
	projectsFolderPath?: string;
	sessionNotesFolderPath?: string;
	countWordsbyLinks?: boolean;
	countWordsbyTags?: boolean;
	countWordsbyFolders?: boolean;
	countSelectedProjectFile?: boolean;

}

const DEFAULT_ACTIVITIES = ['Writing', 'Editing', 'Revising', 'Researching', 'Brainstorming', 'Outlining'];
const DEFAULT_PROJECT_TYPES: ProjectType[] = [
	{ name: 'Short Story', typeDescription: 'A brief fictional narrative.', minWords: 1000, maxWords: 7500 },
	{ name: 'Novella', typeDescription: 'A short novel or long short story.', minWords: 7500, maxWords: 40000 },
	{ name: 'Novel', typeDescription: 'A long fictional narrative.', minWords: 40000, maxWords: 200000 },
	{ name: 'Poetry Collection', typeDescription: 'A compilation of poems.', minWords: 1000, maxWords: 20000 },
	{ name: 'Non-Fiction Book', typeDescription: 'A factual book on a specific topic.', minWords: 20000, maxWords: 150000 },
	{ name: 'Article', typeDescription: 'A short piece for magazines or journals.', minWords: 500, maxWords: 5000 },
];
const DEFAULT_SETTINGS: ScriptoriumSettings = {
	sessionStart: undefined,
	sessionEnd: undefined,
	sessionStarted: 'false',
	activityTypes: DEFAULT_ACTIVITIES,
	projectTypes: DEFAULT_PROJECT_TYPES,
	selectedProject: '',
	selectedSessionActivity: '',
	wordCountStart: undefined,
	wordCountEnd: undefined,
	projectsFolderPath: 'Projects',
	sessionNotesFolderPath: 'Writing Sessions',
	countWordsbyLinks: true,
	countWordsbyTags: false,
	countWordsbyFolders: false,
}

export default class ScriptoriumPlugin extends Plugin {
	settings: ScriptoriumSettings;
	projectFilesCache: string[] = [];
	selectedProjectFilesCache: string[] = [];
	cacheInitialized: boolean = false;
	selectedProjectCacheInitialized: boolean = false;
	statusBarItemEl: HTMLElement | null = null;

	//TODO-InProgress: Cleanup "Notice" calls - maximum of one Notice per user event.
	//TODO-InProgress: Cleanup code.
	//TODO-InProgress: Test various "countWordsby" settings to ensure the logic works in practice.
	//TODO: Better/more sophisticated user experience in "Activity Types" and "Project Types" settings
	//TODO-Done: Remove automatic appendage of Date/Time to Project File Names so that the file name is saved _only_ as the project name passed by the user.
	//TODO: Add some marker to Writing Project file names to indicate they are Writing Projects. Maybe "... Project" or "... Writing Project" or else "... Scriptorium Project"? Probably simply "... Project"
	
	
	// Method to capture the current date and time and save it to sessionStart setting
	async captureSessionStart() { 
		const now = new Date();
		this.settings.sessionStart = now.toISOString();
		await this.saveSettings();
		new Notice(`Session start time recorded: ${now.toLocaleString()}`);
	}

	// Method to capture the current date and time and save it to sessionEnd setting
	async captureSessionEnd() { 
		const now = new Date();	
		this.settings.sessionEnd = now.toISOString();
		await this.saveSettings();
		//new Notice(`Session end time recorded: ${now.toLocaleString()}`);
	}


	// Method to refresh the cache of project files
	async refreshProjectFilesCache() {
        this.projectFilesCache = await this.scanProjectFiles();
        this.cacheInitialized = true;
    }

	// Method to refresh the cache of project files for the selected project
	async refreshSelectedProjectFilesCache(selectedProject: string) {
		this.selectedProjectFilesCache = await this.scanFilesForSelectedProject(selectedProject);
		this.selectedProjectCacheInitialized = true;
	}

	// Method to scan and return project files (used for initial cache population and refresh)
	// This method scans all markdown files in the vault and returns an array of file paths that contain both 'scriptorium' and 'writing-project' tags in their front matter
	async scanProjectFiles(): Promise<string[]> {
        const files = this.app.vault.getMarkdownFiles();
        const result: string[] = [];
        for (const file of files) {
            const content = await this.app.vault.read(file);
            const match = content.match(/^---\n([\s\S]*?)\n---/);
            if (match) {
                const yaml = match[1];
                let tags: string[] = [];
                const inlineTagsMatch = yaml.match(/tags:\s*\[([^\]]+)\]/);
                if (inlineTagsMatch) {
                    tags = inlineTagsMatch[1].split(',').map(t => t.trim().replace(/^['"]|['"]$/g, ''));
                } else {
                    const multilineTagsMatch = yaml.match(/tags:\s*\n((?:\s*-\s*[^\n]+\n?)+)/);
                    if (multilineTagsMatch) {
                        tags = multilineTagsMatch[1]
                            .split('\n')
                            .map(line => line.match(/-\s*(.+)/))
                            .filter(Boolean)
                            .map(match => match![1].trim());
                    }
                }
                if (tags.includes('scriptorium') && tags.includes('writing-project')) {
                    result.push(file.path);
                }
            }
        }
        return result;
    }

	// Method to listen for whenever a file is created, deleted, or modified and refresh the project files cache accordingly
async registerFileChangeListener() {
		//Listen for file changes to refresh selected project files cache

		this.registerEvent(
			this.app.vault.on('create', () => this.refreshSelectedProjectFilesCache(this.settings.selectedProject))
		);
		this.registerEvent(
			this.app.vault.on('delete', () => this.refreshSelectedProjectFilesCache(this.settings.selectedProject))
		);
		this.registerEvent(
			this.app.vault.on('modify', () => this.refreshSelectedProjectFilesCache(this.settings.selectedProject))
		);
			// Listen for file changes to refresh Projects cache
        this.registerEvent(
            this.app.vault.on('create', () => this.refreshProjectFilesCache())
        );
        this.registerEvent(
            this.app.vault.on('delete', () => this.refreshProjectFilesCache())
        );
        this.registerEvent(
            this.app.vault.on('modify', () => this.refreshProjectFilesCache())
        );

		return;
	}
	// TODO-DONE: Determine where in the code to call this method to ensure the listener is registered appropriately

	


	// Method to scan and return files related to the selected project based on links, tags, or folder location
	async scanFilesForSelectedProject(selectedProject: string): Promise<string[]> {
		const files = this.app.vault.getMarkdownFiles();
		const result: string[] = [];
		const projectBaseName = selectedProject.replace(/.*[\\/]/, '').replace(/\.md$/, '');
		for (const file of files) {
			const content = await this.app.vault.read(file);
			const match = content.match(/^---\n([\s\S]*?)\n---/);
			let tags: string[] = [];
			if (match) {
				const yaml = match[1];
				const inlineTagsMatch = yaml.match(/tags:\s*\[([^\]]+)\]/);
				if (inlineTagsMatch) {
					tags = inlineTagsMatch[1].split(',').map(t => t.trim().replace(/^['"]|['"]$/g, ''));
				} else {
					const multilineTagsMatch = yaml.match(/tags:\s*\n((?:\s*-\s*[^\n]+\n?)+)/);
					if (multilineTagsMatch) {
						tags = multilineTagsMatch[1]
							.split('\n')
							.map(line => line.match(/-\s*(.+)/))
							.filter(Boolean)
							.map(match => match![1].trim());
					}	
				}
			}

			// TODO-INPROGRESS: Implement logic based on user settings to determine which criteria to use (links, tags, folders)
			// TODO: Implement logic to avoid counting the selected project file itself unless specified in settings
			// TODO-DONE: Implement logic to avoid counting files tagged as 'writing-session'
			// TODO: Decide how to handle case if the result set is empty (no matches found) - return an empty array or include the selected project file by default? Currently I believe this returns an empty array.
			
			// Check for links to the selected project file
			const linkRegex = new RegExp(`\\[\\[${projectBaseName.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&')}\\]\\]`, 'i');
			const hasLink = linkRegex.test(content);
			// Check for tags matching the selected project name
			// Note: Project names can have spaces, but to be valid tags, thosse spaces need to be converted to hyphens - for example, not 'the great american novel' but 'the-great-american-novel'.
			// TODO: After converting projectBaseName to Lower Case, figure out how to replace blank spaces with hyphens.
			// const tagToCheck = projectBaseName.toLowerCase().replace(/ /gi,'-');
			const hasTag = tags.some(tag => tag.toLowerCase() === projectBaseName.toLowerCase().replace(/ /gi,'-')); // test to see if this works.
			// new Notice (`Checking for files with tag: ${tagToCheck}; current file lists: ${tags}`)
			// Check if the file is in the same folder as the selected project
			const inSameFolder = this.settings.countWordsbyFolders && file.path.startsWith(selectedProject.replace(/\\/g, '/').replace(/\/[^\/]+$/, '') + '/');
			// Checks the file against boolean settings and pushes file to 'result' if it matches settings criteria.
			// TODO: Validate this works by trying various settings criteria checked and unchecked.
			if (((hasLink && this.settings.countWordsbyLinks) || (this.settings.countWordsbyTags && hasTag) || (inSameFolder && this.settings.countWordsbyFolders)) && (this.settings.countSelectedProjectFile || file.path !== selectedProject ) && !tags.includes('writing-session')) {
				result.push(file.path);
			}
		}
		return result;
	}	

	//Method to get cached project files, refreshing cache if not initialized
	async getProjectFiles(): Promise<string[]> {
        if (!this.cacheInitialized) {
            await this.refreshProjectFilesCache();
        }
        return this.projectFilesCache;
    }

	// Method to get cached files for the selected project, refreshing cache if not initialized or if selected project has changed
	async getFilesForSelectedProject(selectedProject: string): Promise<string[]> {
		if (!this.selectedProjectCacheInitialized || this.settings.selectedProject !== selectedProject) {
			await this.refreshSelectedProjectFilesCache(selectedProject);
			this.settings.selectedProject = selectedProject;
			await this.saveSettings();
		}
		return this.selectedProjectFilesCache;
	}

	// Method to set status bar text
	setStatusBarText (text: string) {
		if (this.statusBarItemEl) {
			this.statusBarItemEl.setText(text);
		}
	}


	// Method to count words in a given file path
	async countWordsInFile(filePath: string): Promise<number> {
    	const file = this.app.vault.getAbstractFileByPath(filePath);
    	if (file && file instanceof TFile && file.extension === 'md') {
        	const content = await this.app.vault.read(file);
        	// Remove front matter
        	const body = content.replace(/^---[\s\S]*?---\n/, '');
        	// Count words
        	return body.split(/\s+/).filter(Boolean).length;
    	}
    	return 0;
	}

	// Method to count total words across multiple files
	async countWordsInFiles(filePaths: string[]): Promise<number> {
		let totalWords = 0;
		for (const path of filePaths) {
			const count = await this.countWordsInFile(path);
			totalWords += count;
		}
		if (filePaths.length === 0) {
			//new Notice('No files found for the selected project based on current settings. Word count set to 0.');
		} else {
			//new Notice(`Counted a total of ${totalWords} words across ${filePaths.length} files for the selected project.`);
		}

		return totalWords;
	}	


	// Method to open a modal dialog to confirm session start
	openSessionStartModal() {	
		new SciptoriumStartSessionModal(this.app, this, async ({selectedActivity, selectedFile, confirmed}) => {
			
			if (!confirmed) {
				new Notice('Session tracking not started.');
				return;	
			}
			// If the user confirmed, capture session start time
			if (confirmed) {
				//new Notice(`Session started at: ${now.toLocaleString()}`);
				await this.captureSessionStart();
				
				// Save selected activity and project to settings
				this.settings.selectedSessionActivity = selectedActivity;
				this.settings.selectedProject = selectedFile;
				// Refresh selected project files cache
				await this.refreshSelectedProjectFilesCache(selectedFile);
				// Save settings
				await this.saveSettings();
				
				// Count words in files related to the selected project based on user settings
				const relatedFiles = await this.getFilesForSelectedProject(selectedFile);
				const totalWordCount = await this.countWordsInFiles(relatedFiles);
				this.settings.wordCountStart = totalWordCount;


				// Set status bar text to indicate session is active
				const fileBaseName = selectedFile.replace(/.*[\\/]/, '').replace(/\.md$/, '');
				this.setStatusBarText(`Scriptorium: Tracking (${selectedActivity} for project "${fileBaseName}")`);
				// Set session started flag
				this.settings.sessionStarted = 'true';
				await this.saveSettings();

			} else {
				new Notice('Session tracking not started.');
			}
		}).open();
	}


	// Method to open a modal dialog to confirm session end
	async openSessionEndModal() {
		// Calculate end word count based on current files in the selected project
		// If wordCountStart is defined, count words in files related to the selected project based on user settings and calculate the difference
		/*
		console.log('Opening session end modal and testing word count conditions...');
		console.log('Calculating end word count for selected project:', this.settings.selectedProject);
		console.log('Current word count start:', this.settings.wordCountStart);
		
		if (this.settings.wordCountStart === undefined && this.settings.selectedProject) {
			console.log('No starting word count defined, setting to 0');
		}
		*/

		// Update and populate word count end
		if (this.settings.wordCountStart !== undefined && this.settings.selectedProject) {
			await this.refreshSelectedProjectFilesCache(this.settings.selectedProject);
			const relatedFiles = await this.getFilesForSelectedProject(this.settings.selectedProject);
			// console.log('Related files for selected project:', relatedFiles);
			const totalWordCount = await this.countWordsInFiles(relatedFiles);
			this.settings.wordCountEnd = totalWordCount;
			await this.saveSettings();
		};
		// Log current word count end for debugging
		// console.log('Current word count end:', this.settings.wordCountEnd);


		new ScriptoriumEndSessionModal(this.app, this, async ({wordCount, confirmed}) => {
			if (!confirmed) {
				new Notice('Session not tracked.');
				
				return;
			}
			// If the user confirmed, capture session end time
			if (confirmed) {
				// new Notice('Session ended.');
				await this.captureSessionEnd();
				
				const now = new Date();
				const formattedDateFileName = String(now.getFullYear()) + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0') + '_' + String(now.getHours()).padStart(2, '0') + String(now.getMinutes()).padStart(2, '0');
				// Create the note content with session start and end times and note creation date converted to local time
				const { sessionStart, sessionEnd } = this.settings;
				const tzOffset = -new Date(sessionStart || '').getTimezoneOffset();
				const sessionStartLocal = sessionStart ? new Date(new Date(sessionStart).getTime() + tzOffset * 60000).toISOString().slice(0, 19).replace('T', ' ') : 'N/A';
				const sessionEndLocal = sessionEnd ? new Date(new Date(sessionEnd).getTime() + tzOffset * 60000).toISOString().slice(0, 19).replace('T', ' ') : 'N/A';
				const nowLocal = new Date(new Date(now).getTime() + tzOffset * 60000).toISOString().slice(0, 19).replace('T', ' ');
				const fileBaseName = this.settings.selectedProject.replace(/.*[\\/]/, '').replace(/\.md$/, '');



				// Generate Front Matter and Note Content
				const frontMatter = `---\ntitle: Writing Session - ${formattedDateFileName}\ndate: ${nowLocal}\nsessionStart: ${sessionStartLocal}\nsessionEnd: ${sessionEndLocal}\nactivityType: ${this.settings.selectedSessionActivity}\ntags: [writing-session, scriptorium]\nprojects: ["[[${fileBaseName}]]"]\nwordCount: ${wordCount}\n---\n\n`;
				const noteContent = `# Writing Session\n\n**Session Start:** ${sessionStartLocal || 'N/A'}\n\n**Session End:** ${sessionEndLocal || 'N/A'}\n\n---\n\n*This note was automatically generated by the Scriptorium Plugin.*`;
				const fullContent = frontMatter + noteContent;
				// Determine file path for saving the note
				const fileBasePath = this.settings.sessionNotesFolderPath ? this.settings.sessionNotesFolderPath.replace(/\/+$/,'') : 'Writing Sessions';
				// Ensure the folder path exists, create if not
				await this.app.vault.createFolder(fileBasePath).catch(() => { /* Folder already exists */ });
				// Full file path with folder and filename
				
				const fileNamePath = `${fileBasePath}`+`\\` + `Writing Session - ${formattedDateFileName}.md`;
				new Notice(`Session ended at ${now.toLocaleString()}. Creating writing session note: ${fileBaseName}`);

				this.createNewNote(fileNamePath, fullContent);
				// Clear session start, end, selected project and activity type after creating the note
				this.settings.sessionStart = undefined;
				this.settings.sessionEnd = undefined;
				this.settings.selectedProject = '';
				this.settings.selectedSessionActivity = '';
				// Reset session started flag
				this.settings.sessionStarted = 'false';
				// Reset word count start and end
				this.settings.wordCountStart = undefined;
				this.settings.wordCountEnd = undefined;
				// Save settings
				await this.saveSettings();
				// new Notice('Writing session note created!');
				// Reset status bar text to indicate no active session
				this.setStatusBarText('Scriptorium: Ready');

			} else {
				new Notice('Session not tracked.');
			}
		}).open();


	}
	// Method to open a modal dialog to confirm session tracking and create a new note if confirmed, with sessionStart and sessionEnd timestamps saved in the note
	// Methodno longer needed replaced by openSessionStartModal and openSessionEndModal
	/*
	openSessionModal() {
		new ScriptoriumSessionModal(this.app, this, async ({selectedActivity, confirmed, selectedFile, wordCount}) => { 
			//new Notice(`Modal result: ${result}`);
			if (!confirmed) {
				new Notice('Session not tracked.');
				return;	
			}
	
			// If the user confirmed, create a new note with session details
			if (confirmed) { 
				// new Notice('Creating writing session note...');
				const now = new Date();
				const formattedDateFileName = String(now.getFullYear()) + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0') + '_' + String(now.getHours()).padStart(2, '0') + String(now.getMinutes()).padStart(2, '0');
				// Create the note content with session start and end times and note creation date converted to local time
				const { sessionStart, sessionEnd } = this.settings;
				const tzOffset = -new Date(sessionStart || '').getTimezoneOffset();
				const sessionStartLocal = sessionStart ? new Date(new Date(sessionStart).getTime() + tzOffset * 60000).toISOString().slice(0, 19).replace('T', ' ') : 'N/A';
				const sessionEndLocal = sessionEnd ? new Date(new Date(sessionEnd).getTime() + tzOffset * 60000).toISOString().slice(0, 19).replace('T', ' ') : 'N/A';
				const nowLocal = new Date(new Date(now).getTime() + tzOffset * 60000).toISOString().slice(0, 19).replace('T', ' ');
				const fileBaseName = selectedFile.replace(/.*[\\/]/, '').replace(/\.md$/, '');


				const frontMatter = `---\ntitle: Writing Session - ${formattedDateFileName}\ndate: ${nowLocal}\nsessionStart: ${sessionStartLocal}\nsessionEnd: ${sessionEndLocal}\nactivityType: ${selectedActivity}\ntags: [writing-session, scriptorium]\nprojects: ["[[${fileBaseName}]]"]\nwordCount: ${wordCount}\n---\n\n`;
				const noteContent = `# Writing Session\n\n**Session Start:** ${sessionStartLocal || 'N/A'}\n\n**Session End:** ${sessionEndLocal || 'N/A'}\n\n---\n\n*This note was automatically generated by the Scriptorium Plugin.*`;
				const fullContent = frontMatter + noteContent;
				const fileName = `Writing Session - ${formattedDateFileName}.md`;
				new Notice(`Creating note: ${fileName}`);
				// console.log('Attempting to create note with filename:', fileName);
				// await this.app.vault.create(fileName, noteContent);
				this.createNewNote(fileName, fullContent);
				// Clear session start and end after creating the note
				this.settings.sessionStart = undefined;
				this.settings.sessionEnd = undefined;
				// Reset session started flag
				this.settings.sessionStarted = 'false';
				// Clear selected project and activity type
				this.settings.selectedProject = '';
				this.settings.selectedSessionActivity = '';
				// Reset word count start and end
				this.settings.wordCountStart = undefined;
				this.settings.wordCountEnd = undefined;
				// Save settings
				await this.saveSettings();
				new Notice('Writing session note created!');
			} else {
				new Notice('Session not tracked.');
			}
		}).open();
	}
	*/
	async createNewProject(title: string, projectType: string, tags: string[]) {
		// Turn argument 'projectType' into a tag-string.
		const projectTypeTag = projectType.toLowerCase().replace(/ /gi,'-');
		
		// Append "... Project" signifier to the end of the Project Title
		const titleFull = title.concat (' Project');

		// Concatenate user-entered tags into a single string for front matter together with the tags 'scriptorium' and 'writing-project'
		
		
		const allTags = [
			...tags.map(tag => tag.trim()).filter(Boolean),
			`${projectTypeTag}`,
			'scriptorium',
			'writing-project'
		];
		
		// Get current date and time in current timezone.
		const currDateTime = new Date();
		const tzOffset = -new Date(currDateTime || '').getTimezoneOffset();
		const currDateTimeLocal = currDateTime ? new Date(new Date(currDateTime).getTime() + tzOffset * 60000).toISOString().slice(0, 19).replace('T', ' ') : 'N/A';



		const allTagsConcat = allTags.join(', ');
		new Notice(`Creating new project: ${title} with tags: ${allTagsConcat}`);
		const now = new Date(); // No Longer Needs?
		const formattedDateFileName = String(now.getFullYear()) + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0'); // No Longer Needed?
		const frontMatter = `---\ntitle: ${titleFull}\ncreatedDate: ${currDateTimeLocal}\nprojectType: ${projectType}\ntags: [${allTagsConcat}]\nwritingComplete: false\n---\n\n`;
		const noteContent = `# ${title}\n\n*This writing project was created using the Scriptorium Plugin.*`;
		const fullContent = frontMatter + noteContent;
		const fileBasePath = this.settings.projectsFolderPath ? this.settings.projectsFolderPath.replace(/\/+$/,'') : 'Projects';
		// Ensure the folder path exists, create if not
		await this.app.vault.createFolder(fileBasePath).catch(() => { /* Folder already exists */ });
		// Remove date from filename
		// const fileNamePath = fileBasePath + `\\${title} - ${formattedDateFileName}.md`;
		const fileNamePath = fileBasePath + `\\${titleFull}.md`;
		this.createNewNote(fileNamePath, fullContent);
	}
	
	openProjectModal() {
		new ScriptoriumProjectsModal(this.app, this, async ({ title, selectedProjectType, tags, confirmed }) => {
			if (confirmed) {
				
				// Create New Project Note
				this.createNewProject (title, selectedProjectType, tags);


			} else {
				new Notice('Project creation cancelled.');
			}
		}).open();
	}

	// Method to create a new note, checking for existing files to avoid overwriting
	// TODO-done: check the entire vault for a file with the same name - note that a file in a different folder with the same name can cause the word counting logic to fail.
	async createNewNote(fileName: string, fileContent: string): Promise<void> {
		const { vault } = this.app;
		const { adapter } = vault; 

		// Extract base name from the provided fileName (removes folder path)
		const newBaseName = fileName.replace(/.*[\\]/,'');

		// Get all markdown files in the vault
		const allFiles = vault.getMarkdownFiles();

		//Check if any file in the vault has the same base name
		const duplicate = allFiles.find(file => file.name === newBaseName);

		if (duplicate) {
			new Notice(`A note named "${newBaseName}" already exists in your vault (at "${duplicate.path}"). Please choose a different name.`);
			return;
		}

		// Check if file already exists
		if (await adapter.exists(fileName)) {
			new Notice(`A note with the name "${fileName}" already exists. Please try again.`);
			return;
		}

		await vault.create(fileName, fileContent);
		//new Notice(`New note created: ${fileName}`);
	}


	// This function is called when the plugin is loaded

	async onload() {
		await this.loadSettings();
		await this.refreshProjectFilesCache();

		// Register file change listener
		await this.registerFileChangeListener();


		this.statusBarItemEl = this.addStatusBarItem();
		this.statusBarItemEl.setText('Scriptorium: Ready');
		


		// This creates an icon in the left ribbon.
		const ribbonIconEl = this.addRibbonIcon('clock', 'Scriptorium: Writing session capture', (evt: MouseEvent) => {
			// Called when the user clicks the icon.
			// Toggle session start/end state (note: the sessionStarted setting is a string 'true' or 'false' for compatibility with settings storage) (default is 'false') (the sessionStarted setting is updated within the modals whenever a session start or end is confirmed)
			// If sessionStarted is 'false', open the session start modal and set sessionStarted to 'true'
			// If sessionStarted is 'true', open the session end modal and set sessionStarted to 'false'
			// If sessionStarted is undefined (first time), treat it as 'false' and open the session start modal
			// After opening the appropriate modal, save the updated sessionStarted state to settings
			if (this.settings.sessionStarted === 'false' || this.settings.sessionStarted === undefined) {
				this.openSessionStartModal();
			} else if (this.settings.sessionStarted === 'true') {
				this.openSessionEndModal();
			}
		});
		
		// Perform additional things with the ribbon
		ribbonIconEl.addClass('scriptorium-ribbon-class');

		const ribbonBookIconEL = this.addRibbonIcon('book-open-text', 'Scriptorium: Create a new writing project', (evt: MouseEvent) => {
			// Called when the user clicks the icon.
			this.openProjectModal();
		});



		// This adds a simple command that can be triggered anywhere
		// This command provides redundancy with the Scriptorium Project Modal ribbon button
		this.addCommand({
			id: 'open-scriptorium-project-modal',
			name: 'Create a new writing project',
			callback: () => {
				this.openProjectModal();
			}
		});

		// This command provides redundancy with the Scriptorium Session Capture ribbon button
		this.addCommand({
			id: 'open-scriptorium-session-modal',
			name: 'Writing session capture (Start/End)',
			callback: () => {
				if (this.settings.sessionStarted === 'false' || this.settings.sessionStarted === undefined) {
					this.openSessionStartModal();
				} else if (this.settings.sessionStarted === 'true') {
					this.openSessionEndModal();
				}
			}
		})

		// This adds an editor command that can perform some operation on the current editor instance
		/*this.addCommand({
			id: 'sample-editor-command',
			name: 'Sample editor command',
			editorCallback: (editor: Editor, view: MarkdownView) => {
				console.log(editor.getSelection());
				editor.replaceSelection('Sample Editor Command');
			}
		});*/
		// This adds a complex command that can check whether the current state of the app allows execution of the command
		/*this.addCommand({
			id: 'open-sample-modal-complex',
			name: 'Open sample modal (complex)',
			checkCallback: (checking: boolean) => {
				// Conditions to check
				const markdownView = this.app.workspace.getActiveViewOfType(MarkdownView);
				if (markdownView) {
					// If checking is true, we're simply "checking" if the command can be run.
					// If checking is false, then we want to actually perform the operation.
					if (!checking) {
						
						//
					}

					// This command will only show up in Command Palette when the check function returns true
					return true;
				}
			}
		});*/

		// This adds a settings tab so the user can configure various aspects of the plugin
		this.addSettingTab(new ScriptoriumSettingTab(this.app, this));

		// If the plugin hooks up any global DOM events (on parts of the app that doesn't belong to this plugin)
		// Using this function will automatically remove the event listener when this plugin is disabled.
		this.registerDomEvent(document, 'click', (evt: MouseEvent) => {
			console.log('click', evt);
		});

		// When registering intervals, this function will automatically clear the interval when the plugin is disabled.
		this.registerInterval(window.setInterval(() => console.log('setInterval'), 5 * 60 * 1000));
	}

	onunload() {

	}

	async loadSettings() {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
	}

	async saveSettings() {
		await this.saveData(this.settings);
	}

	ensureBoolean(value: boolean | undefined, fallback = false): boolean {
    	return typeof value === "boolean" ? value : fallback;
	}
}

class SciptoriumStartSessionModal extends Modal {
	plugin: ScriptoriumPlugin

	onSubmit: (result: { selectedActivity: string; selectedFile: string; confirmed: boolean}) => void;

	constructor(app: App, plugin: ScriptoriumPlugin, onSubmit: (result: { selectedActivity: string; selectedFile: string; confirmed: boolean }) => void) {
		super(app);
		this.plugin = plugin;
		this.onSubmit = onSubmit;
	}

	onOpen() {
		const {contentEl} = this;

		this.setTitle('Begin tracking this writing session?');

		contentEl.createEl("h2", { text: "Select Writing Activity" });
		let selectedActivity = this.plugin.settings.activityTypes[0] || "";
    	let confirmed = false;
		let selectedFile = "";
		let files: string[] = [];
		
		// Dropdown to select activity type
		new Setting(contentEl)
      		.setName("Activity")
			.setDesc("Select the type of writing activity you engaged in")
      		.addDropdown(dropdown => {
        		this.plugin.settings.activityTypes.forEach(type => {
          			dropdown.addOption(type, type);
        		});
        		dropdown.setValue(selectedActivity);
        		dropdown.onChange(value => {
          			selectedActivity = value;
        		});
      		});
		// Add file selector for project files (if any exist) with "Create New Project..." option
		new Setting(contentEl)
        .setName("Project File")
        .setDesc("Select a writing project file")
        .addDropdown(async dropdown => {
            files = await this.plugin.getProjectFiles();
            files.forEach(path => {
                dropdown.addOption(path, path);
            });
			dropdown.addOption("create-new-project", "Create New Project...");
            if (files.length > 0) {
                selectedFile = files[0];
                dropdown.setValue(selectedFile);
            }
            dropdown.onChange(value => {
                if (value === "create-new-project") {

					new ScriptoriumProjectsModal(this.app, this.plugin, async ({ title, selectedProjectType, tags, confirmed }) => {
						if (confirmed) {
							// Create new Project Note
							await this.plugin.createNewProject (title,selectedProjectType, tags );
							
							// Concatenate user-entered tags into a single string for front matter together with the tags 'scriptorium' and 'writing-project'
							/*
							const allTags = [
							...tags.map(tag => tag.trim()).filter(Boolean),
							'scriptorium',
							'writing-project'
							];
							const allTagsConcat = allTags.join(', ');
							new Notice(`Creating new project: ${title} with tags: ${allTagsConcat}`);
							const now = new Date();
							const formattedDateFileName = String(now.getFullYear()) + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
							const frontMatter = `---\ntitle: ${title}\ncreatedDate: ${now.toISOString().slice(0, 19).replace('T', ' ')}\ntags: [${allTagsConcat}]\nwritingComplete: false\n---\n\n`;
							const noteContent = `# ${title}\n\n*This writing project was created using the Scriptorium Plugin.*`;
							const fullContent = frontMatter + noteContent; */
							const fileBasePath = this.plugin.settings.projectsFolderPath ? this.plugin.settings.projectsFolderPath.replace(/\/+$/,'') : 'Projects';
							// Ensure the folder path exists, create if not
							// await this.app.vault.createFolder(fileBasePath).catch(() => { /* Folder already exists */ });
							// Full file path with folder and filename
							const fileNamePath = `${fileBasePath}`+`\\`+`${title}.md`;
							// this.plugin.createNewNote(fileNamePath, fullContent);

							// After creating a new project, refresh the project files cache and update the dropdown options	
							await this.plugin.refreshProjectFilesCache();
							files = await this.plugin.getProjectFiles();
							const newFilePath = fileNamePath
							//new Notice(`Detected New Project file: ${newFilePath}`);
							if (newFilePath) {
								//new Notice(`Adding New Project to dropdown options: ${newFilePath}`);
								dropdown.addOption(newFilePath, newFilePath);
								dropdown.setValue(newFilePath);
								selectedFile = newFilePath;
							}
						}
					}).open();
				} else {
					// Otherwise, just set the selected file as usual
					selectedFile = value;
				}

            });
        });

	
		// Submit button
		new	Setting(this.contentEl)
			.setName('Submit?')
			.setDesc('Click to start tracking this writing session.')
			.addButton((btn) =>
				btn
					.setButtonText('Submit')
					.setCta()
					.onClick(() => {
						confirmed = true;
						this.close();
						this.onSubmit({
							selectedActivity, 
							selectedFile,
							confirmed,
						});
					})
			);
	}


	onClose() {
		const {contentEl} = this;
		contentEl.empty();
	}
}

class ScriptoriumEndSessionModal extends Modal {
	plugin: ScriptoriumPlugin;
	onSubmit: (result: {wordCount: number; confirmed: boolean}) => void;

	constructor(app: App, plugin: ScriptoriumPlugin, onSubmit: (result: {wordCount: number; confirmed: boolean  }) => void) {
		super(app);
		this.plugin = plugin;
		this.onSubmit = onSubmit;
	}

	onOpen() {
		const {contentEl} = this;
		this.setTitle('Track this writing session?');

    	let confirmed = false;

		// Calculate end word count based on current files in the selected project
		// If wordCountStart is defined, count words in files related to the selected project based on user settings and calculate the difference
		
		/* if (this.plugin.settings.wordCountStart !== undefined && this.plugin.settings.selectedProject) {
			this.plugin.getFilesForSelectedProject(this.plugin.settings.selectedProject).then(async (relatedFiles) => {
				const totalWordCount = await this.plugin.countWordsInFiles(relatedFiles);
				this.plugin.settings.wordCountEnd = totalWordCount;
				await this.plugin.saveSettings();
			});
		}*/

		// let acceptWords = true;
		
		// Word count input (optional)
		let wordCount = 0;
		// Calculate default word count as the difference between wordCountEnd and wordCountStart (if both are defined)
		if (this.plugin.settings.wordCountStart !== undefined && this.plugin.settings.wordCountEnd !== undefined) {
			const defaultWordCount = this.plugin.settings.wordCountEnd - this.plugin.settings.wordCountStart;
			if (defaultWordCount >= 0) {
				wordCount = defaultWordCount;
			}
		}
		// Display the calculated word count as a placeholder in the input field
		// TODO: Consider making this a non-editable field to avoid confusion
		// TODO: Consider adding a checkbox to allow user to accept the calculated word count or enter a custom value
		// TODO: Consider adding a note that if the calculated word count is 0, it may be due to no files being found for the selected project based on current settings
		// TODO: Consider adding a note that if the calculated word count is negative, it may be due to files being deleted or moved during the session
		// TODO: Figure out how to handle the case if the calculated word count is negative - show 0, show the negative value, or show a warning?
		// TODO: Figure out how to format the word count number with commas for thousands, millions, etc.
		// If wordCount is 0, show 'e.g., 500' as placeholder instead
		// If wordCount is greater than 0, show the calculated word count as placeholder
		const placeholderText = wordCount > 0 ? `${wordCount}` : 'e.g., 500';

		// Toggle box to allow user to accept calculated word count value automatically. If toggled off, the next text box becomes editable.
		/*
		new Setting(contentEl)
			.setName('Accept Caclulated Word Count?')
			.setDesc('Leave checked to accept the calculated word count total; uncheck to manually overwrite the word count total.')
			.addToggle((tgl) =>
				tgl
					.setValue(true)
					// .registerOptionListener ()
					// check if a listener is needed to be able to toggle the disabled state of the following text box for word count and, if so, how to implement and use the listener.
					.onChange((value)=> {
						acceptWords = value;
						new Notice (`Toggle value: ${acceptWords}`)
					})
			);
			*/	

		// Input for word count
		new Setting(contentEl)
			.setName('Word Count (optional)')
			.setDesc('Enter the word count for this session (if applicable)')
			.addText((text) =>
				text
					.setPlaceholder(`${placeholderText}`)
					// .setDisabled (acceptWords)
					.onChange((value) => {
						const parsed = parseInt(value);
						wordCount = isNaN(parsed) ? 0 : parsed;
					})
			);

	
		// Submit button
		new	Setting(this.contentEl)
			.setName('Submit?')
			.setDesc('Click to track this writing session.')
			.addButton((btn) =>
				btn
					.setButtonText('Submit')
					.setCta()
					.onClick(() => {
						confirmed = true;
						this.close();
						this.onSubmit({
							wordCount,
							confirmed,
						});
					})
			);
	}


	onClose() {
		const {contentEl} = this;
		contentEl.empty();
	}
}

// This "ScriptoriumSessionModal" is no longer needed, as it is replaced by "ScriptoriumStartSessionModal" and "ScriptoriumEndSessionModal"
/*
class ScriptoriumSessionModal extends Modal {
	plugin: ScriptoriumPlugin;
	onSubmit: (result: { selectedActivity: string; confirmed: boolean; selectedFile: string; wordCount: number}) => void;

	constructor(app: App, plugin: ScriptoriumPlugin, onSubmit: (result: { selectedActivity: string; confirmed: boolean; selectedFile: string; wordCount: number }) => void) {
		super(app);
		this.plugin = plugin;
		this.onSubmit = onSubmit;
	}

	onOpen() {
		const {contentEl} = this;
		this.setTitle('Track this writing session?');

		contentEl.createEl("h2", { text: "Select Writing Activity" });
		let selectedActivity = this.plugin.settings.activityTypes[0] || "";
    	let confirmed = false;
		let selectedFile = "";
		
		// Dropdown to select activity type
		new Setting(contentEl)
      		.setName("Activity")
			.setDesc("Select the type of writing activity you engaged in")
      		.addDropdown(dropdown => {
        		this.plugin.settings.activityTypes.forEach(type => {
          			dropdown.addOption(type, type);
        		});
        		dropdown.setValue(selectedActivity);
        		dropdown.onChange(value => {
          			selectedActivity = value;
        		});
      		});
		// Add file selector for project files (if any exist)
		new Setting(contentEl)
        .setName("Project File")
        .setDesc("Select a writing project file")
        .addDropdown(async dropdown => {
            const files = await this.plugin.getProjectFiles();
            files.forEach(path => {
                dropdown.addOption(path, path);
            });
            if (files.length > 0) {
                selectedFile = files[0];
                dropdown.setValue(selectedFile);
            }
            dropdown.onChange(value => {
                selectedFile = value;
            });
        });

		// Word count input (optional)
		let wordCount = 0;
		new Setting(contentEl)
			.setName('Word Count (optional)')
			.setDesc('Enter the word count for this session (if applicable)')
			.addText((text) =>
				text
					.setPlaceholder('e.g., 500')
					.onChange((value) => {
						const parsed = parseInt(value);
						wordCount = isNaN(parsed) ? 0 : parsed;
					})
			);

	
		// Submit button
		new	Setting(this.contentEl)
			.setName('Submit?')
			.setDesc('Click to track this writing session.')
			.addButton((btn) =>
				btn
					.setButtonText('Submit')
					.setCta()
					.onClick(() => {
						// new Notice('Session tracked!');
						confirmed = true;
						this.close();
						this.onSubmit({
							selectedActivity, 
							confirmed,
							selectedFile,
							wordCount,
						});
					})
			);
	}


	onClose() {
		const {contentEl} = this;
		contentEl.empty();
	}
}
*/

class ScriptoriumProjectsModal extends Modal {
	plugin: ScriptoriumPlugin;
	onsubmit: (result: { title: string; selectedProjectType: string; tags: string[]; confirmed: boolean }) => void;

	constructor(app: App, plugin: ScriptoriumPlugin, onsubmit: (result: { title: string; selectedProjectType: string; tags: string[]; confirmed: boolean }) => void) {
		super(app);
		this.plugin = plugin;
		this.onsubmit = onsubmit;
	}
	onOpen() {
		const {contentEl} = this;
		this.setTitle('Create New Writing Project');
		let title = '';
		let tags: string[] = [];
		let selectedProjectType = this.plugin.settings.projectTypes[0]?.name || "";
		let typeDescription = this.plugin.settings.projectTypes[0]?.typeDescription || "";
		let minWords = this.plugin.settings.projectTypes[0]?.minWords || 0;
		let maxWords = this.plugin.settings.projectTypes[0]?.maxWords || 0;
		let confirmed = false;
		// Input for project title
		new Setting(contentEl)
			.setName('Project Title')
			.setDesc('Enter the title of your writing project')
			.addText((text) =>
				text.onChange((value) => {
					title = value;
				})
			);

		// Dropdown to select project type
		// TODO: currently Project Type isn't saved _anywhere_ in the actual project note! Rectify this, either by including the Project Type as a Tag, or else as a separate file property.
		new Setting(contentEl)
			.setName('Project Type')
			.setDesc('Select the type of writing project')
			.addDropdown((dropdown) => {
				this.plugin.settings.projectTypes.forEach((pt) => {
					dropdown.addOption(pt.name, pt.name);
				});
				dropdown.setValue(selectedProjectType);
				dropdown.onChange((value) => {
					selectedProjectType = value;
					const pt = this.plugin.settings.projectTypes.find((pt) => pt.name === value);
					minWords = pt?.minWords || 0;
					maxWords = pt?.maxWords || 0;
					typeDescription = pt?.typeDescription || "";
					typeAndWordCountSetting.setDesc(`Description: ${typeDescription} | Word Count Range: ${minWords} - ${maxWords}`);
				});
			});

		const typeAndWordCountSetting = new Setting(contentEl)
			.setName('Type Description and Word Count Range')
			.setDesc(`Description: ${typeDescription} | Word Count Range: ${minWords} - ${maxWords}`);


		// Input for project tags
		new Setting(contentEl)
			.setName('Project Tags')
			.setDesc('Enter tags for your project, separated by commas')
			.addText((text) =>
				text.onChange((value) => {
					tags = value.split(',').map((tag) => tag.trim()).filter(Boolean);
				})
			);
		// Submit button
		new Setting(this.contentEl)
			.setName('Submit?')
			.setDesc('Click to create the new writing project.')
			.addButton((btn) =>
				btn	
					.setButtonText('Submit')
					.setCta()
					.onClick(() => {
						//new Notice('Project created!');	
						confirmed = true;
						this.close();
						this.onsubmit({
							title,
							selectedProjectType,
							tags,
							confirmed,
						});
					})
			);
	}	
}

class ScriptoriumSettingTab extends PluginSettingTab {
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
