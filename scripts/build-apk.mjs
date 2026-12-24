import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const root = process.cwd();
const androidDir = path.join(root, 'android');

const adoptiumDir = 'C:\\Program Files\\Eclipse Adoptium';
let javaHome = process.env.JAVA_HOME || '';
if (!javaHome && fs.existsSync(adoptiumDir)) {
  const jdks = fs
    .readdirSync(adoptiumDir)
    .filter((d) => d.startsWith('jdk-21') || d.startsWith('jdk-17'))
    .sort()
    .reverse();
  if (jdks.length > 0) javaHome = path.join(adoptiumDir, jdks[0]);
}

const androidHome =
  process.env.ANDROID_HOME ||
  path.join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk');

const env = {
  ...process.env,
  ...(javaHome ? { JAVA_HOME: javaHome, PATH: `${path.join(javaHome, 'bin')};${process.env.PATH}` } : {}),
  ...(androidHome ? { ANDROID_HOME: androidHome } : {}),
};

console.log('1/3 Building web bundle...');
execSync('npm run build', { cwd: root, stdio: 'inherit', env });

console.log('2/3 Syncing Capacitor Android project...');
execSync('npx cap copy android', { cwd: root, stdio: 'inherit', env });

console.log('3/3 Compiling Android APK with Gradle...');
execSync('gradlew.bat assembleDebug --no-daemon', {
  cwd: androidDir,
  stdio: 'inherit',
  env,
});

const builtApk = path.join(androidDir, 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk');
const destApk = path.join(root, 'Stock ERP.apk');
fs.copyFileSync(builtApk, destApk);
console.log(`\nAPK ready: ${destApk}`);
