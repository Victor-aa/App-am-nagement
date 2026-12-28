; Fermeture de l'application avant une installation ou une mise à jour.
;
; Claude lance son relais avec « Atelier Van.exe » et le relance dès qu'il s'arrête. La vérification
; d'origine d'electron-builder ne sait pas s'en débarrasser et affiche « ne peut pas être fermé ».
; Ici, le programme est d'abord mis de côté, ce que Windows permet même s'il tourne : plus rien ne
; peut le relancer, puis on arrête ce qui reste. Un fichier vide garde sa place, car l'installateur
; regarde s'il existe pour conserver les raccourcis.

!include LogicLib.nsh

!ifndef BUILD_UNINSTALLER
  ; Dossier de la version déjà installée, qui peut différer du dossier choisi.
  Var ancienDossier
!endif

!macro mettreDeCote DOSSIER
  ${if} ${FileExists} "${DOSSIER}\${APP_EXECUTABLE_FILENAME}"
    Delete "${DOSSIER}\${APP_EXECUTABLE_FILENAME}.ancien"
    ClearErrors
    Rename "${DOSSIER}\${APP_EXECUTABLE_FILENAME}" "${DOSSIER}\${APP_EXECUTABLE_FILENAME}.ancien"
    ${ifNot} ${Errors}
      FileOpen $R9 "${DOSSIER}\${APP_EXECUTABLE_FILENAME}" w
      FileClose $R9
    ${endIf}
    ClearErrors
  ${endIf}
!macroend

!macro remettreEnPlace DOSSIER
  ${if} ${FileExists} "${DOSSIER}\${APP_EXECUTABLE_FILENAME}.ancien"
    Delete "${DOSSIER}\${APP_EXECUTABLE_FILENAME}"
    Rename "${DOSSIER}\${APP_EXECUTABLE_FILENAME}.ancien" "${DOSSIER}\${APP_EXECUTABLE_FILENAME}"
  ${endIf}
!macroend

!macro customCheckAppRunning
  ; Demande de fermeture normale d'abord, pour laisser l'application finir d'enregistrer.
  nsExec::Exec `"$SYSDIR\taskkill.exe" /IM "${APP_EXECUTABLE_FILENAME}"`
  Pop $R0
  ${if} $R0 != 128 ; 128 : aucun programme de ce nom
    Sleep 1500
  ${endIf}

  !ifndef BUILD_UNINSTALLER
    ReadRegStr $ancienDossier SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}" InstallLocation
    !insertmacro mettreDeCote "$INSTDIR"
    ${if} $ancienDossier != ""
    ${andIf} $ancienDossier != $INSTDIR
      !insertmacro mettreDeCote "$ancienDossier"
    ${endIf}
  !endif

  StrCpy $R1 0
  ${do}
    nsExec::Exec `"$SYSDIR\taskkill.exe" /F /IM "${APP_EXECUTABLE_FILENAME}"`
    Pop $R0
    ${if} $R0 == 128
      ${exitDo}
    ${endIf}
    Sleep 500
    IntOp $R1 $R1 + 1
    ${if} $R1 >= 20
      StrCpy $R1 0
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$(appCannotBeClosed)" /SD IDCANCEL IDRETRY reessayer
      !ifndef BUILD_UNINSTALLER
        !insertmacro remettreLeProgramme
      !endif
      SetErrorLevel 2
      Quit
      reessayer:
    ${endIf}
  ${loop}
  ; Laisse Windows libérer les fichiers.
  Sleep 500
!macroend

!ifndef BUILD_UNINSTALLER
  !macro remettreLeProgramme
    !insertmacro remettreEnPlace "$INSTDIR"
    ${if} $ancienDossier != ""
      !insertmacro remettreEnPlace "$ancienDossier"
    ${endIf}
  !macroend

  ; Comme la vérification d'origine, mais le programme est remis en place si l'ancienne version n'a pas pu être retirée.
  !macro customUnInstallCheck
    ${if} ${Errors}
      DetailPrint `Uninstall was not successful. Not able to launch uninstaller!`
    ${elseIf} $R0 != 0
      !insertmacro remettreLeProgramme
      MessageBox MB_OK|MB_ICONEXCLAMATION "$(uninstallFailed): $R0" /SD IDOK
      SetErrorLevel 2
      Quit
    ${endIf}
  !macroend
!endif
