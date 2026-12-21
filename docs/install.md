# Installing Choekay

Download from the [releases page](https://github.com/bugloper/choekay/releases). Each release lists `SHA256SUMS.txt`; you can compare a download against it (Windows: `certutil -hashfile <file> SHA256`, macOS/Linux: `shasum -a 256 <file>`).

The app includes its fonts (Jomolhari, Noto Serif Tibetan, Gentium Plus). You do not need to install any Tibetan font or keyboard to open documents and print PDFs. To type, use your system's Dzongkha or Tibetan keyboard (see the end of this page).

## Windows 10 and 11

1. Download `Choekay-<version>-windows-x64-setup.exe`. On a Windows-on-ARM laptop (Snapdragon), take the `arm64` one. Not sure which you have? `Choekay-<version>-windows-setup.exe` contains both and installs the right one; it is twice the size.
2. Run it. The build is not code-signed yet, so Microsoft Defender SmartScreen may say **"Windows protected your PC"**. Click **More info → Run anyway**.
3. Choose to install for your user only (no administrator rights needed) and the folder. The installer adds Start-menu and desktop shortcuts and associates `.choekay` files with Choekay.

Uninstall from **Settings → Apps → Installed apps → Choekay**.

**No installer (portable):** download `Choekay-<version>-win-x64.zip`, extract it anywhere (for example a USB stick) and run `Choekay.exe`. File association is not set up in this case.

## macOS (12 Monterey or later)

1. Download the `.dmg`: `mac-arm64` for Apple silicon (M1 or later), `mac-x64` for Intel Macs. ( → About This Mac shows which you have.)
2. Open it and drag **Choekay** to **Applications**.
3. The app is not notarized by Apple yet. The first time, **right-click (or Control-click) Choekay in Applications → Open → Open**.
   If macOS instead says the app "is damaged and can't be opened", that is the download quarantine flag. Remove it in Terminal:
   ```sh
   xattr -dr com.apple.quarantine /Applications/Choekay.app
   ```

## Linux (64-bit)

**Debian, Ubuntu and derivatives (recommended):**
```sh
sudo apt install ./Choekay-<version>-linux-amd64.deb
```
Then start Choekay from the applications menu, or run `choekay`.

**Other distributions (AppImage):**
```sh
chmod +x Choekay-<version>-linux-x86_64.AppImage
./Choekay-<version>-linux-x86_64.AppImage
```
- If it says FUSE is missing, install `libfuse2` (Ubuntu 22.04+: `sudo apt install libfuse2t64` or `libfuse2`).
- On Ubuntu 24.04 and later, AppArmor blocks the Chromium sandbox of AppImages. Either use the `.deb`, or run the AppImage with `--no-sandbox`.

## Typing Dzongkha and Tibetan

Choekay uses your operating system's keyboard:
- **Windows**: Settings → Time & language → Language & region → Add a language → **Dzongkha** (Dzongkha keyboard) or **Tibetan (PRC)**.
- **macOS**: System Settings → Keyboard → Input Sources → **+** → **Dzongkha** or **Tibetan – Wylie / Otani / Standard**.
- **Linux**: add the **Dzongkha** or **Tibetan** layout (XKB `bt` / `cn(tib)`) in your desktop's keyboard settings, or use an IBus/m17n Tibetan input method.

## Updating

From version 0.1.2, Choekay checks GitHub for a newer release a few seconds after it starts. You can also check by hand: **Help ▸ Check for Updates…** on Windows and Linux, **Choekay ▸ Check for Updates…** on macOS. If there is one, a bar appears at the top of the window:

- **Windows and Linux (AppImage, deb):** click **Download update**. When it finishes, click **Restart and update**. If the document has unsaved changes, Choekay asks you to save it first. Choose **When I quit** instead and the update installs the next time you close Choekay. The deb update asks for your password.
- **macOS:** click **Download from GitHub** and install the new `.dmg` as described above. Choekay is not signed with an Apple developer certificate, and macOS refuses to let an unsigned app replace itself.

Versions 0.1.0 and 0.1.1 cannot update themselves: install 0.1.2 by hand once.

To update by hand, install the new version over the old one. Your documents are separate files and are not touched. Crash-recovery copies live in the app's data folder:
- Windows: `%APPDATA%\Choekay\autosave`
- macOS: `~/Library/Application Support/Choekay/autosave`
- Linux: `~/.config/Choekay/autosave`

## Reporting problems

Open an issue at https://github.com/bugloper/choekay/issues with your system, the Choekay version (title bar / About) and, if possible, the `.choekay` file or a PDF that shows the problem.
