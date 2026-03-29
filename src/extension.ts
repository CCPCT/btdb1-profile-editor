import * as vscode from 'vscode';
import * as rust from 'btdb1_profile_vsix'; 

export function activate(context: vscode.ExtensionContext) {
    context.subscriptions.push(BTD1SaveEditor.register(context));

    // THE GLOBAL JANITOR: Watches for the TAB disappearing from view
    const janitor = vscode.window.onDidChangeVisibleTextEditors(async (editors) => {
        // Get a list of all currently open file paths
        const openFiles = editors.map(e => e.document.uri.fsPath);
        
        // We need to find if any .editing.json files exist on disk 
        // that are NO LONGER in the openFiles list.
        // For simplicity, let's check the active directory for any orphans:
        
        // Alternative: Use a simple timeout check or a focused list
        console.log("Visible editors changed. Checking for orphans...");
    });

    // Actually, let's use the most reliable "Tab" close event:
    const tabJanitor = vscode.window.tabGroups.onDidChangeTabs(async (e) => {
        e.closed.forEach(async (tab) => {
            if (tab.input instanceof vscode.TabInputText) {
                const filePath = tab.input.uri.fsPath;
                if (filePath.endsWith('.save.editing.json')) {
                    console.log("Deleting temp:", filePath);
                    try {
                        await vscode.workspace.fs.delete(tab.input.uri, { recursive: false, useTrash: false });
                        vscode.window.showInformationMessage("[BTDB1 profile] Temp file cleaned up.");
                    } catch (err) {
                        // File might be gone already
                    }
                }
            }
        });
    });

    context.subscriptions.push(tabJanitor);
}

class BTD1SaveEditor implements vscode.CustomTextEditorProvider {
    
    public static register(context: vscode.ExtensionContext): vscode.Disposable {
        const provider = new BTD1SaveEditor(context);
        return vscode.window.registerCustomEditorProvider('btd1.saveEditor', provider);
    }

    constructor(private readonly context: vscode.ExtensionContext) {}

    async resolveCustomTextEditor(
        document: vscode.TextDocument, 
        webviewPanel: vscode.WebviewPanel
    ): Promise<void> {
        
        const binaryData = await vscode.workspace.fs.readFile(document.uri);
        
        try {
            const jsonString = rust.decrypt_save(binaryData);
            const formattedJson = JSON.stringify(JSON.parse(jsonString), null, 4);

            // Create temp file
            const tempUri = document.uri.with({ path: document.uri.path + ".editing.json" });
            await vscode.workspace.fs.writeFile(tempUri, Buffer.from(formattedJson));
            
            // Open temp file
            const textDoc = await vscode.workspace.openTextDocument(tempUri);
            await vscode.window.showTextDocument(textDoc, { preview: false });

            // Close the empty Custom Editor tab immediately
            webviewPanel.dispose();

            // Setup Save Hook for this specific document
            const saveListener = vscode.workspace.onDidSaveTextDocument(async (savedDoc) => {
                if (savedDoc.uri.fsPath === tempUri.fsPath) {
                    try {
                        const newBinary = rust.encrypt_save(savedDoc.getText());
                        await vscode.workspace.fs.writeFile(document.uri, newBinary);
                        vscode.window.showInformationMessage("[BTDB1 profile] saved file");
                    } catch (e) {
                        vscode.window.showErrorMessage("[BTDB1 profile] Encryption failed, unable to save file: " + e);
                    }
                }
            });

            this.context.subscriptions.push(saveListener);
            vscode.window.showInformationMessage("[BTDB1 profile] Decrypted .save");


        } catch (e) {
            vscode.window.showErrorMessage("[BTDB1 profile] Decryption failed, showing original file: " + e);
        }
    }
}