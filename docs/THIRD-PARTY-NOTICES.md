# 第三者ソフトウェア / ซอฟต์แวร์ของบุคคลที่สาม / Third-party software

**日本語:** 配布ZIPの `notices/` には、ロックファイルに一致した実行時依存関係のライセンス本文・NOTICE・対応するソース配布URLを収録します。`notices/index.json` が名前・バージョン・ライセンスの一覧です。ダウンロードされる Node.js と Azure CLI の配布物は、それぞれの公式パッケージのライセンスを保持します。

**ภาษาไทย:** โฟลเดอร์ `notices/` ใน ZIP มีข้อความสิทธิ์ใช้งาน NOTICE และ URL ซอร์สที่ตรงกับรุ่นของไลบรารีขณะทำงานตามไฟล์ล็อก ดูชื่อ รุ่น และสิทธิ์ใช้งานได้ใน `notices/index.json` รันไทม์ Node.js และ Azure CLI ที่ดาวน์โหลดจะคงไฟล์สิทธิ์ใช้งานของแพ็กเกจทางการไว้

**English:** The ZIP's `notices/` directory contains license texts, notices and corresponding source-package URLs for the locked runtime dependencies. `notices/index.json` lists each name, version and declared license. Downloaded Node.js and Azure CLI distributions retain their own upstream license files.

The graph engine includes unmodified elkjs 0.12.2 (EPL-2.0 OR GPL-3.0-or-later, used under EPL-2.0), with its upstream notices and corresponding source distribution at https://registry.npmjs.org/elkjs/-/elkjs-0.12.2.tgz and https://github.com/kieler/elkjs/tree/0.12.2. Other runtime packages include React, Fluent UI, Monaco, Cytoscape, TanStack Query, React Router, i18next and Zod. Their original license terms remain applicable.

The shell includes selected, unmodified Microsoft Fluent UI System Icons paths from @fluentui/svg-icons 1.1.337 (MIT). The license text is retained at `distribution/license-overrides/fluentui-system-icons.txt` and in the packaged Fluent UI notices. Source: https://github.com/microsoft/fluentui-system-icons.
