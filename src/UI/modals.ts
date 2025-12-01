import { App, Modal, Setting, Notice, Plugin } from 'obsidian';
import type { ModalHost } from 'src/types';

export class SciptoriumStartSessionModal extends Modal {
    plugin: ModalHost;

    onSubmit: (result: { selectedActivity: string; selectedFile: string; confirmed: boolean}) => void;

    constructor(app: App, plugin: ModalHost, onSubmit: (result: { selectedActivity: string; selectedFile: string; confirmed: boolean }) => void) {
        super(app);
        this.plugin = plugin;
        this.onSubmit = onSubmit;
    }

    async onOpen() {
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
                this.plugin.settings.activityTypes.forEach((type: string) => {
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

                    // Open the projects modal
                    new ScriptoriumProjectsModal(this.app, this.plugin, async (res: { title: string; selectedProjectType: string; tags: string[]; confirmed: boolean }) => {
                        const { title, selectedProjectType, tags, confirmed } = res;
                        if (confirmed) {
                            // Create new Project Note
                            await this.plugin.createNewProject (title,selectedProjectType, tags );

                            // After creating a new project, refresh the project files cache and update the dropdown options    
                            await this.plugin.refreshProjectFilesCache();
                            files = await this.plugin.getProjectFiles();
                            const fileBasePath = this.plugin.settings.projectsFolderPath ? this.plugin.settings.projectsFolderPath.replace(/\/+$/,'') : 'Projects';
                            const fileNamePath = `${fileBasePath}`+`\\`+`${title}.md`;
                            const newFilePath = fileNamePath;
                            if (newFilePath) {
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
        new Setting(this.contentEl)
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

export class ScriptoriumEndSessionModal extends Modal {
    plugin: ModalHost;
    onSubmit: (result: {wordCount: number; confirmed: boolean}) => void;

    constructor(app: App, plugin: ModalHost, onSubmit: (result: {wordCount: number; confirmed: boolean  }) => void) {
        super(app);
        this.plugin = plugin;
        this.onSubmit = onSubmit;
    }

    onOpen() {
        const {contentEl} = this;
        this.setTitle('Track this writing session?');

        let confirmed = false;

        let wordCount = 0;
        if (this.plugin.settings.wordCountStart !== undefined && this.plugin.settings.wordCountEnd !== undefined) {
            const defaultWordCount = this.plugin.settings.wordCountEnd - this.plugin.settings.wordCountStart;
            if (defaultWordCount >= 0) {
                wordCount = defaultWordCount;
            }
        }

        const placeholderText = wordCount > 0 ? `${wordCount}` : 'e.g., 500';

        new Setting(contentEl)
            .setName('Word Count (optional)')
            .setDesc('Enter the word count for this session (if applicable)')
            .addText((text) =>
                text
                    .setPlaceholder(`${placeholderText}`)
                    .onChange((value) => {
                        const parsed = parseInt(value);
                        wordCount = isNaN(parsed) ? 0 : parsed;
                    })
            );

        new Setting(this.contentEl)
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

export class ScriptoriumProjectsModal extends Modal {
    plugin: ModalHost;
    onsubmit: (result: { title: string; selectedProjectType: string; tags: string[]; confirmed: boolean }) => void;

    constructor(app: App, plugin: ModalHost, onsubmit: (result: { title: string; selectedProjectType: string; tags: string[]; confirmed: boolean }) => void) {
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
        new Setting(contentEl)
            .setName('Project Type')
            .setDesc('Select the type of writing project')
            .addDropdown((dropdown) => {
                this.plugin.settings.projectTypes.forEach((pt: any) => {
                    dropdown.addOption(pt.name, pt.name);
                });
                dropdown.setValue(selectedProjectType);
                dropdown.onChange((value) => {
                    selectedProjectType = value;
                    const pt = this.plugin.settings.projectTypes.find((pt: any) => pt.name === value);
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
