# FlowSlate 1.1.0

Download: `FlowSlate-v1.1.0.zip` · Checksum: `FlowSlate-v1.1.0.zip.sha256`

## 日本語

- **長いフロー定義の `.txt` 添付モード**: プロンプト全体が 16,000 文字を超える場合、本文からフロー定義 JSON を切り離し、整形済みの `FlowSlate-<FlowName>-<hash8>.txt` を同時に保存します。AI チャットの入力文字数制限や `.json` 拡張子の添付制限を回避できます。
- **配信方法の手動切り替えと再ダウンロード**: 手順 2 の「チャット設定」から「自動 / 常にプロンプトへ含める / 常に .txt ファイルで添付」を選べます。再コピー時の重複保存を防ぎ、専用の `.txt を再ダウンロード` ボタンからいつでも保存し直せます。
- **添付忘れ時の案内ルール**: `.txt` ファイルが添付されていない場合、AI が推測で回答せず、同時保存されたファイルの添付を案内するようプロンプト契約を更新しました。

## ภาษาไทย

- **รองรับการแนบไฟล์ `.txt` สำหรับ Flow ที่มีขนาดใหญ่**: เมื่อ Prompt มีความยาวรวมเกิน 16,000 ตัวอักษร FlowSlate จะแยกข้อมูล JSON ของ Flow ออกมาเป็นไฟล์ `FlowSlate-<FlowName>-<hash8>.txt` และดาวน์โหลดลงในเครื่องของคุณ เพื่อนำไปแนบในแชต AI ด้วยตัวเอง ช่วยหลีกเลี่ยงข้อจำกัดด้านจำนวนตัวอักษรและการแนบไฟล์ `.json`
- **เลือกวิธีส่งข้อมูลและดาวน์โหลดไฟล์ซ้ำได้**: ในขั้นตอนที่ 2 คุณสามารถเลือกวิธีส่งข้อมูล Flow ได้จากเมนู “ตั้งค่าแชต” โดยมี 3 โหมดให้เลือก ได้แก่ “อัตโนมัติ (แนบไฟล์ .txt เมื่อยาว)”, “ใส่ในพรอมป์ต์เสมอ” และ “แนบเป็นไฟล์ .txt เสมอ” หากคัดลอก Prompt เดิมซ้ำ โปรแกรมจะไม่ดาวน์โหลดไฟล์เดิมซ้ำโดยอัตโนมัติ แต่หากต้องการดาวน์โหลดใหม่ สามารถกดปุ่ม `ดาวน์โหลด .txt อีกครั้ง` ได้
- **แจ้งเตือนเมื่อลืมแนบไฟล์**: เพิ่มคำสั่งใน Prompt ให้ AI ขอไฟล์ `.txt` จากผู้ใช้หากลืมแนบไฟล์ เพื่อป้องกันไม่ให้ AI คาดเดาโครงสร้างของ Flow เอง

## English

- **`.txt` attachment mode for long flows**: When a prompt exceeds 16,000 characters, FlowSlate omits inline JSON from the copied prompt and downloads pretty-printed UTF-8 JSON as `FlowSlate-<FlowName>-<hash8>.txt`, avoiding chat character limits and `.json` upload restrictions.
- **Delivery mode setting and re-download action**: Choose between Auto, Always include in prompt, and Always attach as `.txt` file in Step 2 **Chat settings**, with a dedicated **Download .txt again** button and no duplicate downloads on prompt recopy.
- **Missing-attachment prompt safeguard**: Updated prompt instructions so AI chats ask for the downloaded `.txt` file in plain user language when it is not attached instead of guessing the flow structure.
