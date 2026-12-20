<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/img/readme-banner-dark.png">
    <img src="docs/img/readme-banner.png" alt="FlowSlate" width="960">
  </picture>
</p>

# FlowSlate

[日本語](README.md) · **ภาษาไทย** · [English](README.en.md)

แอปบน Windows สำหรับช่วยปรับแก้โฟลว์ Power Automate ที่มีอยู่แล้วได้เร็วขึ้นด้วยแชต AI ที่คุณใช้อยู่ทุกวัน
แทนที่จะคลิกแก้ทีละขั้นตอนบนเบราว์เซอร์ คุณสามารถบอก AI ว่าอยากปรับตรงไหน ตรวจดูความต่างและแผนภาพ แล้วอัปเดตกลับไปอย่างปลอดภัย

## เริ่มใช้ได้ทันทีอย่างสบายใจ

- **ไม่ต้องติดตั้ง ไม่ต้องใช้สิทธิ์ผู้ดูแลระบบ**: แตกไฟล์ ZIP แล้วเปิดใช้งานได้ทันที ทุกอย่างทำงานบนเครื่องของคุณเอง
- **ไม่ต้องใช้ API Key ของ AI**: คัดลอกและวางกับแชต AI ที่องค์กรอนุญาต (เช่น Copilot หรือ ChatGPT) ด้วยตัวเอง ไม่มีข้อมูลโฟลว์ถูกส่งออกไปโดยอัตโนมัติ
- **ลองแก้ได้อย่างมั่นใจ**: ย้อนกลับการเปลี่ยนแปลงทั้งชุดได้ในคลิกเดียว สำรองฉบับเดิมให้อัตโนมัติก่อนอัปเดต และหยุดให้ทันทีหากมีคนอื่นแก้โฟลว์นั้นไปก่อนหน้า

## ตัวอย่างหน้าจอ

![หน้าจอแก้ไขโฟลว์และการตรวจความต่างจาก AI ใน FlowSlate](docs/img/editor-th.png)

![หน้าจอแผนภาพโฟลว์แบบเปรียบเทียบก่อนและหลังแก้ไข](docs/img/diagram-th.png)

## เริ่มต้นใช้งาน

1. ดาวน์โหลด `FlowSlate-v1.0.0.zip` จาก [GitHub Releases](https://github.com/Shiftified/flow-slate/releases/latest) แตกไฟล์ลงในโฟลเดอร์ แล้วเปิด `Start FlowSlate.cmd`
2. เมื่อเบราว์เซอร์เปิดขึ้น ให้ลงชื่อเข้าใช้ด้วยบัญชีบริษัท
3. เลือกโฟลว์ที่ต้องการ แล้วปรับแก้ร่วมกับแชต AI ก่อนอัปเดตกลับไปที่ Power Automate

## ลิงก์

- [คู่มือการใช้งาน](docs/USER-GUIDE.th.md) · [บันทึกประจำรุ่น](docs/RELEASE-NOTES.md) · [Development (EN)](docs/DEVELOPMENT.md) · [ซอฟต์แวร์ของบุคคลที่สาม](docs/THIRD-PARTY-NOTICES.md) · [MIT License](LICENSE)
- สำหรับรันจากซอร์สโค้ด (Node.js 22.12+): `npm ci` → `npm run build` → `npm start`

_FlowSlate เป็นเครื่องมืออิสระ ไม่ใช่ผลิตภัณฑ์ทางการของ Microsoft_
