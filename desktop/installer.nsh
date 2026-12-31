; Atualização com janela. O app chama o instalador com /S, que esconde tudo: a pessoa via o Estúdio sumir,
; tentava abrir no meio da troca e dava erro. Aqui a atualização mostra só a barra de progresso e reabre sozinha.
; Instalação comum e instalação silenciosa sem --updated (a do robô) não mudam.

!macro customInit
  ${If} ${isUpdated}
  ${AndIf} ${Silent}
  ${AndIf} $hasPerMachineInstallation == "0"
    SetSilent normal
  ${EndIf}
!macroend

; Sem isto, a atualização pararia na pergunta "instalar para quem?".
!macro customInstallMode
  !ifndef BUILD_UNINSTALLER
    ${If} ${isUpdated}
    ${AndIf} $hasPerMachineInstallation == "0"
      StrCpy $isForceCurrentInstall "1"
    ${EndIf}
  !endif
!macroend

!macro customPageAfterChangeDir
  Function atualizandoMostrar
    ${If} ${isUpdated}
      !insertmacro MUI_HEADER_TEXT "Atualizando o Estúdio IA" "Leva cerca de um minuto. Espere esta janela fechar antes de abrir o Estúdio."
      SendMessage $HWNDPARENT ${WM_SETTEXT} 0 "STR:Atualizando o Estúdio IA"
      BringToFront
    ${EndIf}
  FunctionEnd
  !define MUI_PAGE_CUSTOMFUNCTION_SHOW atualizandoMostrar
!macroend

!macro customFinishPage
  Function StartApp
    ${If} ${isUpdated}
      StrCpy $1 "--updated"
    ${Else}
      StrCpy $1 ""
    ${EndIf}
    ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" "$1"
  FunctionEnd

  ; Na atualização não há o que clicar: reabre, se foi pedido, e fecha.
  Function atualizandoFim
    ${If} ${isUpdated}
      ${If} ${isForceRun}
        HideWindow
        Call StartApp
      ${EndIf}
      Abort
    ${EndIf}
  FunctionEnd

  !define MUI_FINISHPAGE_RUN
  !define MUI_FINISHPAGE_RUN_FUNCTION "StartApp"
  !define MUI_PAGE_CUSTOMFUNCTION_PRE atualizandoFim
  !insertmacro MUI_PAGE_FINISH
!macroend
