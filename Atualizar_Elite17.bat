@echo off
cd /d "%~dp0"
git pull --ff-only || goto erro
python scripts\gerar_elite17.py || goto erro
call eas update --branch production --message "Atualiza Elite17" || goto erro
echo PRONTO
pause
exit /b
:erro
echo DEU ERRO, veja a mensagem acima
pause
