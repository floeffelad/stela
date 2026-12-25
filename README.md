# STELA

Interaktive Lern-App zu Dramaturgie und Storytelling. Zum Start `index.html` im Browser öffnen. Die App benötigt keinen Build und keinen lokalen Server.

Die Lehrtexte liegen in `text/`. Die App liest die eingebetteten Fassungen aus `data.js`, damit sie auch direkt vom Dateisystem startet. Änderungen an den XML-Texten müssen deshalb auch in `data.js` übernommen werden.

Die Wiedergabe verwendet die MP4-Dateien unter `video/` und die MP3-Dateien unter `sounds/`. Im lokalen Projekt verweisen beide Pfade auf die vorhandenen Medien im übergeordneten Ordner. In einem separaten Checkout müssen die entsprechenden Medienordner ergänzt werden.
