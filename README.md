# 🌟 PikoWorld — 3D Sosyal Dünya & UGC Oyun Prototipi (MVP v0.1)

**Roblox**'un kullanıcı üretimi mini oyun (UGC) özgürlüğü ile **PK XD**'nin sıcak, çocuk ve aile dostu (6–12 yaş) sosyal mahalle atmosferini birleştiren Web-First 3D oyun prototipi.

## Özellikler (v0.1 MVP)
- **🏛️ Piko Meydanı (Sosyal Hub):** Etkileşimli Müzikli Çeşme, Pati Parkı, Günün Üreticisi Sahnesi, toplanabilir Yıldızlar ve neşeli komşu NPC'ler.
- **👕 Modüler Stilize Avatar:** Ten/kıyafet renkleri, şapkalar (Kedi Kulağı, Taç, Uzay Kaskı, Büyücü), sırt aksesuarları (Peri Kanadı, Roket Çanta) ve animasyonlu ifadeler.
- **🐾 Evcil Hayvan (Pet) Yoldaşı:** Kedi, Köpek, Tavşan, Ejderha — peşinden zıplayarak gelir, sevip besledikçe Neşe kazanıp 3 aşamada evrimleşir.
- **🛡️ Çocuk Güvenli Sohbet (6–12 Yaş):** Sunucu tarafında beyaz liste (whitelist) korumalı, bağlamsal güvenli sohbet ve 3D konuşma balonları + emote çarkı.
- **🏠 Rüya Ev Dekorasyon Editörü:** 0.5m grid-snap yerleşim, döndürme, renk seçimi, çalışan ev trambolini ve JSON kayıt.
- **🌈 Gökkuşağı Parkuru & No-Code UGC Atölyesi:** Tek tıkla `OYNA ⇄ İNŞA ET`, trambolinler, hareketli platformlar, kontrol noktaları, bitiş konfetisi ve arkadaşla paylaşım kodu.
- **🌐 Colyseus Multiplayer Sunucusu:** Aynı odada gerçek zamanlı çok oyunculu senkronizasyon (sunucu kapalıysa otomatik yerel keşif modunda çalışır).

## Çalıştırma

### 1. İstemciyi Başlat (Tarayıcıda Oyna)
```bash
npm --prefix client run dev
```
Tarayıcıda `http://localhost:5173` adresini aç.

### 2. (Opsiyonel) Gerçek Zamanlı Multiplayer Sunucusunu Başlat
```bash
npm --prefix server run dev
```
Sunucu `ws://localhost:2567` üzerinde çalışır; iki tarayıcı sekmesi açarak iki oyuncunun aynı meydanda buluştuğunu görebilirsin!
