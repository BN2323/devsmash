; Windows installer. Installs for the current user only, so it needs no admin rights.
Unicode true
!include MUI2.nsh
!define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\DevSmash"
!define OLDKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\DevStudio"
!define OLDDIR "$LOCALAPPDATA\Programs\Dev Studio"
Name "DevSmash"
OutFile "..\dist\DevSmash-Setup.exe"
InstallDir "$LOCALAPPDATA\Programs\DevSmash"
RequestExecutionLevel user
SetCompressor /SOLID lzma
!define MUI_ICON "icon.ico"
!define MUI_UNICON "icon.ico"
!define MUI_FINISHPAGE_RUN "$INSTDIR\DevSmash.exe"
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Section
  ; The app was called Dev Studio before 2.4. This replaces that copy. Projects and settings are kept elsewhere.
  IfFileExists "${OLDDIR}\Dev Studio.exe" 0 fresh
  ClearErrors
  Delete "${OLDDIR}\Dev Studio.exe"
  IfErrors 0 +3
    MessageBox MB_OK|MB_ICONEXCLAMATION "Dev Studio is still open. Close it, then run this again."
    Abort
  RMDir /r "${OLDDIR}"
  Delete "$DESKTOP\Dev Studio.lnk"
  Delete "$SMPROGRAMS\Dev Studio.lnk"
  DeleteRegKey HKCU "${OLDKEY}"
  fresh:
  ClearErrors
  IfFileExists "$INSTDIR\DevSmash.exe" 0 copy
  Delete "$INSTDIR\DevSmash.exe"
  IfErrors 0 clean
    MessageBox MB_OK|MB_ICONEXCLAMATION "DevSmash is still open. Close it, then run this again."
    Abort
  clean:
  RMDir /r "$INSTDIR"
  copy:
  SetOutPath "$INSTDIR"
  File /r "..\dist\win-unpacked\*.*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$DESKTOP\DevSmash.lnk" "$INSTDIR\DevSmash.exe"
  CreateShortcut "$SMPROGRAMS\DevSmash.lnk" "$INSTDIR\DevSmash.exe"
  WriteRegStr HKCU "${KEY}" "DisplayName" "DevSmash"
  WriteRegStr HKCU "${KEY}" "DisplayVersion" "2.4.0"
  WriteRegStr HKCU "${KEY}" "DisplayIcon" "$INSTDIR\DevSmash.exe"
  WriteRegStr HKCU "${KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
SectionEnd

Section Uninstall
  Delete "$DESKTOP\DevSmash.lnk"
  Delete "$SMPROGRAMS\DevSmash.lnk"
  RMDir /r "$LOCALAPPDATA\Programs\DevSmash"
  DeleteRegKey HKCU "${KEY}"
SectionEnd
