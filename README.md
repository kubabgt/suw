# 🏎️ Suw

Symulator strojenia benzynowego 2.0 turbo. Grzebiesz w mapach zapłonu i mieszanki, patrzysz, co się dzieje w cylindrze, i sprawdzasz na hamowni, czy wyszło lepiej, czy właśnie zabijasz silnik.

### 👉 [Otwórz Suw](https://kubabgt.github.io/suw/)

![Cylinder, wykres ciśnienia, mapa zapłonu i hamownia](img/zrzut.jpg)

## ✨ Co tu jest

- animowany przekrój cylindra: zawory, iskra, płomień i stuki
- wykres ciśnienia i momentu zależnie od wyprzedzenia zapłonu
- mapy 8 × 8 z edycją wielu pól naraz i cofaniem
- paliwo 95, 98 i 102, stopień sprężania i doładowanie
- hamownia, która porównuje dwa ostatnie przebiegi i krzyczy, gdy coś jest za gorące albo stuka
- pięć zadań do zrobienia, wszystkie wykonalne (jest na to test)

## 🤓 Jak to działa (w skrócie)

Program liczy jeden cykl pracy co stopień obrotu wału: ruch tłoka, sprężanie, spalanie według funkcji Wiebego i uciekanie ciepła według uproszczonego wzoru Woschniego. Stuki przewiduje całka Douauda i Eyzata.

⚠️ To model do nauki. Dobrze pokazuje, w którą stronę idą zmiany, ale **nie przepisuj tych liczb do prawdziwego sterownika**.

## 📁 Co jest w folderach

| Gdzie | Co tam jest |
| --- | --- |
| `js/silnik.js` | cała fizyka silnika |
| `js/app.js` | mapy, wykresy, animacja i hamownia |
| `test/` | testy silnika i zadań |
| `css/` | wygląd strony |
| `img/` | zrzuty do tego README |
| `index.html` | strona, od niej wszystko startuje |

## 🚀 Jak odpalić u siebie

Nic nie trzeba instalować ani budować, wystarczy zwykły serwer plików:

```
python -m http.server
```

i wchodzisz na http://localhost:8000. Testy (potrzebny Node): `npm test`.
