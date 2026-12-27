import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
// @ts-expect-error a script of the packing, without types
import { INSTALLER_LICENSE, installerLicense, ownLicense, STATEMENT } from '../../scripts/licenses.mjs';

const { build } = JSON.parse(readFileSync('package.json', 'utf8'));
const template = (name: string) => readFileSync(`node_modules/app-builder-lib/templates/nsis/${name}`, 'utf8');

/** What our script does at a place that electron-builder's templates have for it. */
const macro = (name: string) =>
  new RegExp(`^!macro ${name}\\r?\\n([^]*?)^!macroend`, 'm').exec(readFileSync(build.nsis.include, 'utf8'))?.[1] ?? '';

describe('the installer for Windows', () => {
  it('asks whether to install, then shows the license, and only then installs', () => {
    expect(build.nsis.oneClick).toBe(false);
    expect(build.nsis.license).toBe(INSTALLER_LICENSE);
    expect(macro('customWelcomePage')).toMatch(/MUI_WELCOMEPAGE_TITLE "Do you want to install [^]*!insertmacro MUI_PAGE_WELCOME/);
    // A new electron-builder could drop one of these places, or change their order, without a word
    const pages = ['customWelcomePage', 'licensePage', 'PAGE_INSTALL_MODE', 'MUI_PAGE_INSTFILES'];
    const places = pages.map((page) => template('assistedInstaller.nsh').indexOf(`!insertmacro ${page}\n`));
    expect(Math.min(...places)).toBeGreaterThan(-1);
    expect(places).toEqual([...places].sort((a, b) => a - b));
  });

  it('installs for the current user, without a page about it, and makes no folder before the license', () => {
    expect(build.nsis.perMachine).toBeUndefined();
    expect(macro('customInstallMode')).toContain('StrCpy $isForceCurrentInstall "1"');
    expect(template('multiUserUi.nsh')).toMatch(/!insertmacro customInstallMode[^]*\$isForceCurrentInstall == "1"[^]*!insertmacro setInstallModePerUser\s+Abort/);
    expect(macro('customHeader')).toMatch(/!undef KF_FLAG_CREATE\s+!define KF_FLAG_CREATE 0x00004000/);
    expect(template('multiUser.nsh')).toContain('i ${KF_FLAG_CREATE}');
    expect(template('installer.nsi')).toMatch(/!insertmacro customHeader[^]*Function \.onInit/);
  });

  it('finds the version that is installed, and leaves the settings alone when it is removed', () => {
    expect(build.appId).toBe('app.polychronicon');
    expect(build.nsis.guid).toBeUndefined();
    expect(build.nsis.deleteAppDataOnUninstall).toBeUndefined();
  });

  it('shows the text of LICENSE.txt, word for word, in a form that its page can show', () => {
    const license = ownLicense(readFileSync('LICENSE', 'utf8'));
    const shown = installerLicense(license);
    const words = (text: string) => text.replace(/^\uFEFF/, '').split(/\s+/).filter((word) => !/^=+$/.test(word));
    expect(words(shown)).toEqual(words(license));
    expect(shown.startsWith('\uFEFFCopyright (C) ')).toBe(true); // without the mark, ’ and “ come out as other signs
    expect(shown).toContain(STATEMENT);
    expect(shown).toContain('licensor’s');
    expect(shown.replaceAll('\r\n', '')).not.toMatch(/[\r\n]/);
    // One line for each paragraph, for the page to wrap: whole sentences, or a heading after an empty line
    expect(shown).toContain('\r\n\r\nBy using the software, you agree to all of the terms and conditions below.\r\n\r\nCopyright License\r\n\r\nThe licensor grants you');
    expect(installerLicense('a\r\nb\n\nc\n')).toBe('\uFEFFa b\r\n\r\nc\r\n');
  });
});
