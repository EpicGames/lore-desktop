!include "EnvVarUpdate.nsh"

!macro customInstall
  ${EnvVarUpdate} $0 "Path" "A" "HKCU" "$INSTDIR"
!macroend

!macro customUnInstall
  ${un.EnvVarUpdate} $0 "Path" "R" "HKCU" "$INSTDIR"
!macroend
