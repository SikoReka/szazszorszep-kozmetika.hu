# Szalonbarát UX/UI Kritériumok (Százszorszép Admin & Felületek)

Minden fejlesztésnél és módosításnál kötelező ellenőrizni és jelezni (flagelni), ha bármi eltér az alábbiaktól:

1. **Egy koncepció = Egyféle vezérlő (Egységesség):** Ne keverjük ugyanarra a választásra a `<select>` legördülőt, a kis checkboxot és a chip-gombokat. Minden szakember-választás nagy, ujjbarát név-gombokkal (`pill/chip`) történjen, és minden űrlapmező felett legyen egyértelmű magyar címke (label), ne csak eltűnő placeholder.
2. **Nincs zsúfolt görgetőfal:** Max. 4 logikus fő fül; az adatlétrehozás / szerkesztés ne az oldal alján lévő hosszú űrlap legyen, hanem gombra nyíló letisztult modal vagy összecsukható kártya.
3. **Két lépésen belül kész a napi rutin:** A kezelés lezárása és az esetleges pontbeváltás egy lépésben működjön az Időpontokból, fülváltogatás nélkül. Az adminon belüli vendégfelvétel pontosan kövesse a vendég `/kartya` szabályokat (opcionális születési dátum, külön marketing hozzájárulás).
4. **Nem-ijesztgető keresés:** Soha ne jelenjen meg piros hibaüzenet olyan keresésre, amire van látható találat a szűrt listában.
5. **Modern, látható értesítés (Notification):** Lebegő Toast értesítés a sarokban (+ gomb-állapot), nem csak statikus csík az oldal tetején.
6. **Zéró „fejlesztői zsargon” az adminon:** DB/Cron/Demo műveletek elrejtve egy diszkrét Rendszer & Demo fiókban, ne főgombként. A demo minden aktív szakemberhez töltsön be próbafoglalásokat.
