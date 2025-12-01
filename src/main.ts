import { App, Editor, MarkdownView, Notice, Plugin, PluginSettingTab, Setting, TFile } from 'obsidian';
import { SciptoriumStartSessionModal, ScriptoriumEndSessionModal, ScriptoriumProjectsModal } from './UI/modals';
import { openSessionStartModal, openSessionEndModal, openProjectModal } from './UI/open-modals';
import { createBrotliCompress } from 'zlib';
import { DEFAULT_SETTINGS, ScriptoriumSettingTab } from 'src/types';
import type { ScriptoriumSettings, ProjectType, ModalHost, ScriptoriumPluginInterface } from 'src/types';


export default class ScriptoriumPlugin extends Plugin implements ScriptoriumPluginInterface, ModalHost {
	settings: ScriptoriumSettings;
	projectFilesCache: string[] = [];
	selectedProjectFilesCache: string[] = [];
	cacheInitialized: boolean = false;
	selectedProjectCacheInitialized: boolean = false;
	statusBarItemEl: HTMLElement | null = null;

	async captureSessionStart() {
		const now = new Date();
		this.settings.sessionStart = now.toISOString();
		await this.saveSettings();
		new Notice(`Session start time recorded: ${now.toLocaleString()}`);
	}

	async captureSessionEnd() {
		const now = new Date();
		this.settings.sessionEnd = now.toISOString();
		await this.saveSettings();
	}

	async refreshProjectFilesCache() {
		this.projectFilesCache = await this.scanProjectFiles();
		this.cacheInitialized = true;
	}

	async refreshSelectedProjectFilesCache(selectedProject: string) {
		this.selectedProjectFilesCache = await this.scanFilesForSelectedProject(selectedProject);
		this.selectedProjectCacheInitialized = true;
	}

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

	async registerFileChangeListener() {
		this.registerEvent(
			this.app.vault.on('create', () => this.refreshSelectedProjectFilesCache(this.settings.selectedProject))
		);
		this.registerEvent(
			this.app.vault.on('delete', () => this.refreshSelectedProjectFilesCache(this.settings.selectedProject))
		);
		this.registerEvent(
			this.app.vault.on('modify', () => this.refreshSelectedProjectFilesCache(this.settings.selectedProject))
		);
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

			const linkRegex = new RegExp(`\\[\\[${projectBaseName.replace(/[-\\/\\^$*+?.()|[\\]{}]/g, '\\$&')}\\]\\]`, 'i');
			const hasLink = linkRegex.test(content);
			const hasTag = tags.some(tag => tag.toLowerCase() === projectBaseName.toLowerCase().replace(/ /gi,'-'));
			const inSameFolder = this.settings.countWordsbyFolders && file.path.startsWith(selectedProject.replace(/\\/g, '/').replace(/\/[^\/]+$/, '') + '/');
			if (((hasLink && this.settings.countWordsbyLinks) || (this.settings.countWordsbyTags && hasTag) || (inSameFolder && this.settings.countWordsbyFolders)) && (this.settings.countSelectedProjectFile || file.path !== selectedProject ) && !tags.includes('writing-session')) {
				result.push(file.path);
			}
		}
		return result;
	}

	async getProjectFiles(): Promise<string[]> {
		if (!this.cacheInitialized) {
			await this.refreshProjectFilesCache();
		}
		return this.projectFilesCache;
	}

	async getFilesForSelectedProject(selectedProject: string): Promise<string[]> {
		if (!this.selectedProjectCacheInitialized || this.settings.selectedProject !== selectedProject) {
			await this.refreshSelectedProjectFilesCache(selectedProject);
			this.settings.selectedProject = selectedProject;
			await this.saveSettings();
		}
		return this.selectedProjectFilesCache;
	}

	setStatusBarText (text: string) {
		if (this.statusBarItemEl) {
			this.statusBarItemEl.setText(text);
		}
	}

	async countWordsInFile(filePath: string): Promise<number> {
		const file = this.app.vault.getAbstractFileByPath(filePath);
		if (file && file instanceof TFile && file.extension === 'md') {
			const content = await this.app.vault.read(file);
			const body = content.replace(/^---[\s\S]*?---\n/, '');
			return body.split(/\s+/).filter(Boolean).length;
		}
		return 0;
	}

	async countWordsInFiles(filePaths: string[]): Promise<number> {
		let totalWords = 0;
		for (const path of filePaths) {
			const count = await this.countWordsInFile(path);
			totalWords += count;
		}
		return totalWords;
	}

	openSessionStartModal() {
		openSessionStartModal(this);
	}

	async getLocalDateTime(isoDate: Date): Promise<String> {
		const tzOffset = -new Date(isoDate || '').getTimezoneOffset();
		const localDateTime = isoDate ? new Date(new Date(isoDate).getTime() + tzOffset * 60000).toISOString().slice(0, 19).replace('T', ' ') : 'N/A';
		return localDateTime;
	}

	async openSessionEndModal() {
		await openSessionEndModal(this);
	}

	async createNewProject(title: string, projectType: string, tags: string[]) {
		const projectTypeTag = projectType.toLowerCase().replace(/ /gi,'-');
		const titleFull = title.concat (' Project');
		const allTags = [
			...tags.map(tag => tag.trim()).filter(Boolean),
			`${projectTypeTag}`,
			'scriptorium',
			'writing-project'
		];
		const currDateTime = new Date();
		const tzOffset = -new Date(currDateTime || '').getTimezoneOffset();
		const currDateTimeLocal = currDateTime ? new Date(new Date(currDateTime).getTime() + tzOffset * 60000).toISOString().slice(0, 19).replace('T', ' ') : 'N/A';
		const allTagsConcat = allTags.join(', ');
		new Notice(`Creating new project: ${title} with tags: ${allTagsConcat}`);
		const now = new Date();
		const formattedDateFileName = String(now.getFullYear()) + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
		const frontMatter = `---\ntitle: ${titleFull}\n${this.settings.createDatePropertyName}: ${currDateTimeLocal}\n${this.settings.projTypePropertyName}: ${projectType}\ntags: [${allTagsConcat}]\nwritingComplete: false\n---\n\n`;
		const noteContent = `# ${title}\n\n*This writing project was created using the Scriptorium Plugin.*`;
		const fullContent = frontMatter + noteContent;
		const fileBasePath = this.settings.projectsFolderPath ? this.settings.projectsFolderPath.replace(/\/+$/,'') : 'Projects';
		await this.app.vault.createFolder(fileBasePath).catch(() => { /* Folder already exists */ });
		const fileNamePath = fileBasePath + `\\${titleFull}.md`;
		this.createNewNote(fileNamePath, fullContent);
	}

	openProjectModal() {
		openProjectModal(this);
	}

	async createNewNote(fileName: string, fileContent: string): Promise<void> {
		const { vault } = this.app;
		const { adapter } = vault; 
		const newBaseName = fileName.replace(/.*[\\]/,'')
		const allFiles = vault.getMarkdownFiles();
		const duplicate = allFiles.find(file => file.name === newBaseName);
		if (duplicate) {
			new Notice(`A note named "${newBaseName}" already exists in your vault (at "${duplicate.path}"). Please choose a different name.`);
			return;
		}
		if (await adapter.exists(fileName)) {
			new Notice(`A note with the name "${fileName}" already exists. Please try again.`);
			return;
		}
		await vault.create(fileName, fileContent);
	}

	async onload() {
		await this.loadSettings();
		await this.refreshProjectFilesCache();
		await this.registerFileChangeListener();
		this.statusBarItemEl = this.addStatusBarItem();
		this.statusBarItemEl.setText('Scriptorium: Ready');
		const ribbonIconEl = this.addRibbonIcon('clock', 'Scriptorium: Writing session capture', (evt: MouseEvent) => {
			if (this.settings.sessionStarted === 'false' || this.settings.sessionStarted === undefined) {
				this.openSessionStartModal();
			} else if (this.settings.sessionStarted === 'true') {
				this.openSessionEndModal();
			}
		});
		ribbonIconEl.addClass('scriptorium-ribbon-class');
		const ribbonBookIconEL = this.addRibbonIcon('book-open-text', 'Scriptorium: Create a new writing project', (evt: MouseEvent) => {
			this.openProjectModal();
		});
		this.addCommand({
			id: 'open-scriptorium-project-modal',
			name: 'Create a new writing project',
			callback: () => {
				this.openProjectModal();
			}
		});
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
		});
		this.addSettingTab(new ScriptoriumSettingTab(this.app, this));
		this.registerDomEvent(document, 'click', (evt: MouseEvent) => {
			console.log('click', evt);
		});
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


