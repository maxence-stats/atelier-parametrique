@echo off
REM Réassemble l'application à partir de src\ puis l'ouvre dans le navigateur.
cd /d "%~dp0"
python outils\assembler.py
start "" "%~dp0Atelier.html"
