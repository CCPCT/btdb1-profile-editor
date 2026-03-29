import * as vscode from 'vscode';
import * as rust from 'btdb1_profile_vsix'; 

export function activate(context: vscode.ExtensionContext) {
    // 1. Register the Custom Editor Provider
    const editorProvider = new BTD1SaveEditor(context);
    context.subscriptions.push(
        vscode.window.registerCustomEditorProvider('btd1.saveEditor', editorProvider)
    );

    // 2. The "Smart" Auto-Opener
    context.subscriptions.push(
    vscode.workspace.onDidOpenTextDocument(async (doc) => {
        // 1. Only act on real files ending in .save
        if (doc.fileName.endsWith('.save') && doc.uri.scheme === 'file') {
            try {
                const binaryData = await vscode.workspace.fs.readFile(doc.uri);
                
                // 2. Test if Rust can decrypt it
                rust.decrypt_save(binaryData);

                // 3. If successful, find the active tab and close it ONLY IF it's our .save file
                const activeEditor = vscode.window.activeTextEditor;
                if (activeEditor && activeEditor.document.uri.toString() === doc.uri.toString()) {
                    // Close the "Binary/Raw" view first
                    await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
                }

                // 4. Now open the JSON version
                // This triggers our CustomEditor which creates the .json file
                await vscode.commands.executeCommand('vscode.openWith', doc.uri, 'btd1.saveEditor');

            } catch (e) {
                // Not a BTD1 file? Do nothing. VS Code stays on the .save tab.
                console.log("Not a BTD1 save, leaving file open.");
            }
        }
    })
);

    // 3. Keep the manual command as a backup
    context.subscriptions.push(
        vscode.commands.registerCommand('btdb1-profile-editor.openAsJson', async (uri: vscode.Uri) => {
            const targetUri = uri || vscode.window.activeTextEditor?.document.uri;
            if (targetUri) {
                await vscode.commands.executeCommand('vscode.openWith', targetUri, 'btd1.saveEditor');
            }
        })
    );
}

class BTD1SaveEditor implements vscode.CustomTextEditorProvider {
    constructor(private readonly context: vscode.ExtensionContext) {}

    async resolveCustomTextEditor(document: vscode.TextDocument, webviewPanel: vscode.WebviewPanel): Promise<void> {
        const binaryData = await vscode.workspace.fs.readFile(document.uri);
        try {
            const jsonString = rust.decrypt_save(binaryData);
            const formattedJson = JSON.stringify(JSON.parse(jsonString), null, 4);

            // Create the editable temp file
            const tempUri = document.uri.with({ path: document.uri.path + ".editing.json" });
            await vscode.workspace.fs.writeFile(tempUri, Buffer.from(formattedJson));
            
            const textDoc = await vscode.workspace.openTextDocument(tempUri);
            await vscode.window.showTextDocument(textDoc, { preview: false });

            // Close the empty Custom Editor tab
            webviewPanel.dispose();

            // Save Hook
            const saveListener = vscode.workspace.onDidSaveTextDocument(async (savedDoc) => {
                if (savedDoc.uri.toString() === tempUri.toString()) {
                    try {
                        const newBinary = rust.encrypt_save(savedDoc.getText());
                        await vscode.workspace.fs.writeFile(document.uri, newBinary);
                        vscode.window.setStatusBarMessage("BTD1 Save Updated!", 2000);
                    } catch (e) {
                        vscode.window.showErrorMessage("Encryption failed: " + e);
                    }
                }
            });
            this.context.subscriptions.push(saveListener);
        } catch (e) {
            vscode.window.showErrorMessage("Decryption failed: " + e);
        }
    }
}