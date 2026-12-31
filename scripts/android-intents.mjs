import { readFileSync, writeFileSync } from 'node:fs';

const path = process.argv[2] ?? 'src-tauri/gen/android/app/src/main/AndroidManifest.xml';
const xml = readFileSync(path, 'utf8');
const activity = /<activity\b[^>]*android:name="[^"]*\.MainActivity"[^>]*>/;
if (!activity.test(xml)) throw new Error('Missing Tauri MainActivity');
const filters = ['SEND', 'SEND_MULTIPLE', 'VIEW'].map(action => `
            <intent-filter>
                <action android:name="android.intent.action.${action}" />
                <category android:name="android.intent.category.DEFAULT" />
                <data android:mimeType="image/*" />${action === 'VIEW' ? '\n                <data android:mimeType="application/x-vajrapix-vault" />' : ''}
            </intent-filter>`).join('');
if (!xml.includes('<!-- Vajrapix intents -->')) {
  writeFileSync(path, xml.replace(activity, '$&\n            <!-- Vajrapix intents -->' + filters));
}
