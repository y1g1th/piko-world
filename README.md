# 🏙️ PikoHaven RP — 3D Sosyal Kasaba, 8 Portal Dünyası & Çok Oyunculu RP

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/y1g1th/piko-world)

**Roblox Brookhaven** ve **PK XD**'den ilham alan, 8–12 yaş çocuk dostu 3D sosyal kasaba, çoklu villa dekorasyonu, 8 farklı portal mini-dünyası ve çapraz platform (**PC Web + Android APK**) gerçek zamanlı çok oyunculu oyun!

## ✨ Öne Çıkan Özellikler
- **🏡 8 Adet Sahiplenilebilir Villa Arsası (`#01–#08`) & 5 Villa Stili:** Altın Malikâne (2K), Modern Villa (2K), Galakxy Kromi (2K), Coquette Banliyö, Kraliyet Malikânesi; 3 tek tık hazır oda + 60 eşyalık 3D dekorasyon düzenleyicisi + **🎉 Canlı Villa Partisi** (balonlar, gökyüzü projektörü, tıklanabilir davet).
- **🌀 8 Yol Sonu Portalı & 8 Mini-Dünya:** 🦄 Peri Prenses Bahçesi, 🍭 Şeker Krallığı, 🖤 Kuromi Neon Gecesi, 🏎️ Turbo Kart Pisti, ❄️ Buz Diyarı, 🚀 Ay Üssü, 🧜 Deniz Kızı Resifi, 🌋 Dino Lav Volkanı + `🏆 X/8 Dünya Kupası` ve canlı podyum!
- **🚗 Çoklu Oyuncu Sosyal Dinamikler:** 20 kişilik Colyseus odaları, `PIKO-XXXX` arkadaş oda kodu, **🙋 Arabaya Yolcu Binme**, oyuncu-oyuncu RP etkileşimleri (iyileştirme, ikram, polis düdüğü, sihirli zıplama), ortak hava/saat ve çocuk güvenli sabit sohbet.
- **📱 Android APK & Mobil Dokunmatik Arayüz:** Çift parmak analog joystick + sağ aksiyon yayı, çentik uyumlu yatay HUD, tek tık `⚡ Akıcı / ✨ Yüksek` grafik seçimi ve çevrimdışı Türkçe fontlar.

## 🚀 Canlı Yayına Alma (Tek Tık)
1. Yukarıdaki **Deploy to Render** butonuna tıkla (veya [Render.com](https://render.com) → New → Blueprint → bu repoyu seç; `render.yaml` ve `Dockerfile` otomatik tanınır).
2. Oluşan `https://pikohaven-rp.onrender.com` adresi hem **3D Web oyununu** hem **Colyseus çok oyunculu sunucusunu** aynı anda yayınlar.
3. **Android APK bağlantısı:**
   - Uygulama içinden `📱 Telefon → 👥 Kasaba → ⚙️ Sunucu` bölümüne linki yapıştırıp `🔌 Bağlan` diyebilirsin.
   - Ya da canlı adresi kalıcı olarak yeni APK'ya gömmek için:
     ```powershell
     .\APK_SUNUCULU_DERLE.ps1 "https://pikohaven-rp.onrender.com"
     ```

## 💻 Yerel Geliştirme
```bash
npm --prefix server run dev   # Colyseus sunucu (ws://localhost:2567)
npm --prefix client run dev   # 3D istemci (http://127.0.0.1:5290)
```
