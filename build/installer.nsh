; What the settings of electron-builder (`nsis` in package.json) can't do for the installer. It puts each macro at a place that its own
; script has for it: node_modules/app-builder-lib/templates/nsis. The program that removes the app is made with the same script, and needs none of this.

!ifndef BUILD_UNINSTALLER

; A box to tick on the license page. The button that goes on can't be used until it is ticked.
!define MUI_LICENSEPAGE_CHECKBOX

; The first page. electron-builder has none by itself. The page after it shows the license.
!macro customWelcomePage
  !define MUI_WELCOMEPAGE_TITLE "Do you want to install ${PRODUCT_NAME} ${VERSION}?"
  !define MUI_WELCOMEPAGE_TEXT "It is installed for you only, without administrator rights. A version that is installed already is replaced.$\r$\n$\r$\nThe next page shows the license. When you agree to it there and go on, the installation starts. Before that, nothing is installed.$\r$\n$\r$\nIf ${PRODUCT_NAME} is open, save your work and close it first.$\r$\n$\r$\n$_CLICK"
  !insertmacro MUI_PAGE_WELCOME
!macroend

; For the current user, as in 1.0.0: this passes over the page that offers to install for all users.
!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

; To find out where to install, electron-builder's script asks Windows for the folder "Programs" of the user before the first page, with a flag
; that makes the folder when it is not there. This flag asks for its place only (KF_FLAG_DONT_VERIFY).
!macro customHeader
  !undef KF_FLAG_CREATE
  !define KF_FLAG_CREATE 0x00004000
!macroend

!endif
