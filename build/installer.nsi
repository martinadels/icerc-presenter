; Instalador de ICERC Presenter para Windows (se instala para el usuario, sin pedir administrador)
Unicode true
SetCompressor /SOLID lzma
SetCompressorDictSize 64
RequestExecutionLevel user

!define APPNAME "ICERC Presenter"
!ifndef VERSION
  !define VERSION "1.0.0"
!endif
!ifndef SRC
  !define SRC "..\dist\win-unpacked"
!endif
!define EXE "ICERC Presenter.exe"
!define UNINST_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\ICERCPresenter"

Name "${APPNAME}"
OutFile "${OUTFILE}"
InstallDir "$LOCALAPPDATA\Programs\ICERC Presenter"
InstallDirRegKey HKCU "Software\ICERC Presenter" "InstallDir"
BrandingText "ICERC Presenter ${VERSION}"
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "${APPNAME}"
VIAddVersionKey "FileDescription" "Instalador de ${APPNAME}"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "CompanyName" "ICERC"
VIAddVersionKey "LegalCopyright" "© ICERC"

!include "MUI2.nsh"
!define MUI_ICON "icon.ico"
!define MUI_UNICON "icon.ico"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "Instalar ICERC Presenter ${VERSION}"
!define MUI_WELCOMEPAGE_TEXT "Este asistente instala ICERC Presenter en esta computadora.$\r$\n$\r$\nSi el programa está abierto, cerralo antes de continuar.$\r$\n$\r$\nTus canciones, cultos, temas, fondos y escenas NO se borran: se guardan aparte y siguen ahí después de actualizar o reinstalar."
!define MUI_FINISHPAGE_RUN "$INSTDIR\${EXE}"
!define MUI_FINISHPAGE_RUN_TEXT "Abrir ICERC Presenter"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Spanish"

Section "ICERC Presenter" SecMain
  SetShellVarContext current
  ; si hay una versión anterior, se reemplazan solo los archivos del programa (los datos están en otra carpeta)
  RMDir /r "$INSTDIR\resources"
  RMDir /r "$INSTDIR\locales"
  SetOutPath "$INSTDIR"
  File /r "${SRC}\*.*"
  WriteUninstaller "$INSTDIR\Desinstalar ICERC Presenter.exe"
  CreateShortcut "$DESKTOP\ICERC Presenter.lnk" "$INSTDIR\${EXE}" "" "$INSTDIR\${EXE}" 0
  CreateDirectory "$SMPROGRAMS\ICERC Presenter"
  CreateShortcut "$SMPROGRAMS\ICERC Presenter\ICERC Presenter.lnk" "$INSTDIR\${EXE}" "" "$INSTDIR\${EXE}" 0
  CreateShortcut "$SMPROGRAMS\ICERC Presenter\Desinstalar ICERC Presenter.lnk" "$INSTDIR\Desinstalar ICERC Presenter.exe"
  WriteRegStr HKCU "Software\ICERC Presenter" "InstallDir" "$INSTDIR"
  ; archivos .icerc: se abren con doble clic
  WriteRegStr HKCU "Software\Classes\.icerc" "" "ICERCPresenter.Paquete"
  WriteRegStr HKCU "Software\Classes\ICERCPresenter.Paquete" "" "Paquete de ICERC Presenter"
  WriteRegStr HKCU "Software\Classes\ICERCPresenter.Paquete\DefaultIcon" "" "$INSTDIR\${EXE},0"
  WriteRegStr HKCU "Software\Classes\ICERCPresenter.Paquete\shell\open\command" "" '"$INSTDIR\${EXE}" "%1"'
  ; aparece en Configuración → Aplicaciones
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayName" "${APPNAME}"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINST_KEY}" "Publisher" "ICERC"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayIcon" "$INSTDIR\${EXE},0"
  WriteRegStr HKCU "${UNINST_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINST_KEY}" "UninstallString" '"$INSTDIR\Desinstalar ICERC Presenter.exe"'
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoRepair" 1
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  ; solo se borra el programa. Los datos (%APPDATA%\ICERC Presenter) y los respaldos (Documentos) quedan.
  Delete "$DESKTOP\ICERC Presenter.lnk"
  RMDir /r "$SMPROGRAMS\ICERC Presenter"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "${UNINST_KEY}"
  DeleteRegKey HKCU "Software\Classes\ICERCPresenter.Paquete"
  DeleteRegKey HKCU "Software\Classes\.icerc"
  DeleteRegKey HKCU "Software\ICERC Presenter"
SectionEnd
