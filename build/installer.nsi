Unicode true
!include "MUI2.nsh"
!include "FileFunc.nsh"

!ifndef APP_VERSION
  !define APP_VERSION "2.0.0"
!endif
!ifndef STAGE
  !define STAGE "dist/windows/win-unpacked"
!endif
!ifndef OUTFILE
  !define OUTFILE "dist/HelpBuddy-Setup.exe"
!endif

!define APP_NAME "HelpBuddy"
!define APP_EXE "HelpBuddy.exe"
!define APP_PUBLISHER "HelpBuddy"
!define UNINSTALL_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\HelpBuddy"

Name "${APP_NAME} ${APP_VERSION}"
OutFile "${OUTFILE}"
InstallDir "$LOCALAPPDATA\Programs\HelpBuddy"
InstallDirRegKey HKCU "${UNINSTALL_KEY}" "InstallLocation"
RequestExecutionLevel user
SetCompressor /SOLID lzma
ShowInstDetails show
ShowUninstDetails show

VIProductVersion "2.0.0.0"
VIAddVersionKey "ProductName" "HelpBuddy"
VIAddVersionKey "FileDescription" "HelpBuddy remote assistance installer"
VIAddVersionKey "FileVersion" "${APP_VERSION}.0"
VIAddVersionKey "ProductVersion" "${APP_VERSION}"
VIAddVersionKey "CompanyName" "HelpBuddy"
VIAddVersionKey "LegalCopyright" "Copyright (c) 2026 HelpBuddy"

!define MUI_ICON "${__FILEDIR__}/icon.ico"
!define MUI_UNICON "${__FILEDIR__}/icon.ico"
!define MUI_FINISHPAGE_RUN "$INSTDIR\${APP_EXE}"
!define MUI_FINISHPAGE_RUN_TEXT "Start HelpBuddy now"
BrandingText "HelpBuddy ${APP_VERSION} · Free remote assistance"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Section "HelpBuddy" SecMain
  SectionIn RO
  SetShellVarContext current
  SetOutPath "$INSTDIR"
  File /r "${STAGE}/*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"

  CreateDirectory "$SMPROGRAMS\HelpBuddy"
  CreateShortCut "$SMPROGRAMS\HelpBuddy\HelpBuddy.lnk" "$INSTDIR\${APP_EXE}"
  CreateShortCut "$SMPROGRAMS\HelpBuddy\Uninstall HelpBuddy.lnk" "$INSTDIR\Uninstall.exe"
  CreateShortCut "$DESKTOP\HelpBuddy.lnk" "$INSTDIR\${APP_EXE}"

  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayName" "HelpBuddy"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayVersion" "${APP_VERSION}"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "Publisher" "${APP_PUBLISHER}"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayIcon" "$INSTDIR\${APP_EXE}"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${UNINSTALL_KEY}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegDWORD HKCU "${UNINSTALL_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTALL_KEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  IntFmt $0 "0x%08X" $0
  WriteRegDWORD HKCU "${UNINSTALL_KEY}" "EstimatedSize" "$0"
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  Delete "$DESKTOP\HelpBuddy.lnk"
  RMDir /r "$SMPROGRAMS\HelpBuddy"
  DeleteRegKey HKCU "${UNINSTALL_KEY}"
  Delete "$INSTDIR\${APP_EXE}"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir /r "$INSTDIR"
SectionEnd
