import { buildGs1DigitalLinkPath, validateAndNormalizeGtin } from "./gs1.js";
import {
  EU_BATTERY_ART77_ENFORCEMENT_DATE,
  PRE_CNY_PRINT_LOCK_DEADLINE,
  TECHNICAL_COMPILER_DISCLAIMER,
  classifyBatteryRegulationMode,
  computeDaysUntilDeadline,
} from "./regulation.js";
import type { BatteryCategory } from "./schema.js";

export interface PrintApprovalSheetInput {
  brandName: string;
  modelName?: string;
  gtin: string;
  category: BatteryCategory;
  energyCapacityKwh?: number | null;
  serialOrBatch?: string;
  estimatedUnits?: number;
  language?: "bilingual" | "zh" | "en";
  nowDate?: Date;
}

/**
 * Generates a 1-page printable management approval sheet comparing pre-CNY carton/nameplate
 * QR reprint scrap risk vs $79 CMYK K100 (`0 0 0 1 setcmykcolor`) GTIN-14 pre-lock
 * (100% credited toward $420 / $1,420 annual EU hosting).
 */
export function buildPreCnyPrintApprovalSheet(
  input: PrintApprovalSheetInput
): string {
  const gtinResult = validateAndNormalizeGtin(input.gtin);
  if (!gtinResult.valid || !gtinResult.gtin14) {
    throw new Error(gtinResult.error ?? "Invalid GTIN provided for approval sheet.");
  }

  const classification = classifyBatteryRegulationMode({
    category: input.category,
    energyCapacityKwh: input.energyCapacityKwh,
  });
  const sampleId =
    input.serialOrBatch?.trim() ||
    (classification.requiredGs1Ai === "21" ? "SN20270001" : "LOT2027Q1");
  const canonicalPath = buildGs1DigitalLinkPath({
    gtin: gtinResult.gtin14,
    identifierType: classification.requiredGs1Ai === "21" ? "SERIAL" : "BATCH",
    identifierValue: sampleId,
  });

  const now = input.nowDate ?? new Date();
  const daysToPrintCutoff = computeDaysUntilDeadline(PRE_CNY_PRINT_LOCK_DEADLINE, now);
  const daysToArt77 = computeDaysUntilDeadline(EU_BATTERY_ART77_ENFORCEMENT_DATE, now);
  const brand = input.brandName.trim() || "Your Brand";
  const model = input.modelName?.trim() || "Flagship Battery SKU";
  const units =
    typeof input.estimatedUnits === "number" && input.estimatedUnits > 0
      ? input.estimatedUnits
      : 1000;
  const lang = input.language ?? "bilingual";
  const ctaUrl = `https://siteready.agiscorecard.com/eu-battery?gtin=${encodeURIComponent(
    gtinResult.gtin14
  )}&utm_source=npm_cli&utm_medium=terminal&utm_campaign=pre_cny_approval_sheet`;

  const lines: string[] = [];

  if (lang === "bilingual" || lang === "zh") {
    lines.push(
      `# 欧盟电池护照（(EU) 2023/1542）春节前印箱二维码锁版一页审批单`,
      "",
      `- **品牌 / 型号**：${brand} — ${model}`,
      `- **标准 GTIN-14（GS1 Mod-10 校验通过）**：\`${gtinResult.gtin14}\``,
      `- **电池品类与适用法条**：\`${classification.category}\` → **\`${classification.regulatoryMode}\`**（${
        classification.article77Mandatory
          ? "第 77 条强制数字电池护照，**无 2kWh 豁免**"
          : "第 13(6) 条永久二维码 + 附件 VI 合规页"
      }）`,
      `- **法定 GS1 Digital Link 路由**：\`${canonicalPath}\``,
      `- **关键倒计时**：华南印厂春节锁版截单 \`${PRE_CNY_PRINT_LOCK_DEADLINE}\`（**T-${Math.max(
        0,
        daysToPrintCutoff
      )} 天**） · 欧盟强制生效 \`${EU_BATTERY_ART77_ENFORCEMENT_DATE}\`（**T-${Math.max(
        0,
        daysToArt77
      )} 天**）`,
      "",
      "## 成本与返工风险对比（供研发 / 包装采购 / 总经理 5 分钟拍板）",
      "",
      "| 对比维度 | 常规做法（彩盒印普通 RGB 网页二维码 / 临时短链） | 本次申请方案（SiteReady `$79` `LOCK_79` 印前锁码） |",
      "| --- | --- | --- |",
      "| **油墨防糊码工艺** | RGB 四色套印黑（纸箱/铭牌易套印偏移糊码、海关扫码枪拒识） | **`0 0 0 1 setcmykcolor` 单黑 K100 PostScript EPS/PDF** + 12mm 最小物理尺寸 & 4-module 静区 |",
      "| **欧盟零 Cookie 合规** | 若指向 Shopify 主站普通页会触发 `_shopify_s` / `_ga` Cookie 违规 | 独立西欧节点 `/01/*` 零 Cookie、零 GA4、零外部字体法定视图 |",
      "| **实验室报告未出怎么处理** | 拖到节后延误装柜，或虚填数据面临欧盟市场监管处罚 | **先锁 GTIN-14 路由立即印箱**，未出实验室碳足迹/再生钴字段诚实留 `null` + `missing_reason`，节后补录 |",
      `| **直接费用 vs 报废风险** | 首批 ${units.toLocaleString("en-US")} 台彩盒/铭牌重印返工 + 滞港风险 **€3,000 – €15,000+** | **仅 \`$79\` 一次性锁码**（节后升级 \`$420\` 单线 / \`$1,420\` 多线年度托管 **100% 全额抵扣**） |`,
      "| **防厂商锁定（自托管）** | 依赖第三方短链，欠费即死链 | 支持 **客户自有域名 BYOC CNAME** + 一键导出独立 Cloudflare Worker `.zip` 离线归档包 |",
      "",
      `- **在线锁码与交付入口**：${ctaUrl}`,
      ""
    );
  }

  if (lang === "bilingual") {
    lines.push("---", "");
  }

  if (lang === "bilingual" || lang === "en") {
    lines.push(
      `# One-Page Print-Run Approval Sheet — EU Battery Passport ((EU) 2023/1542)`,
      "",
      `- **Brand / Model**: ${brand} — ${model}`,
      `- **Verified GTIN-14 (GS1 Mod-10 PASS)**: \`${gtinResult.gtin14}\``,
      `- **Category & Mandate**: \`${classification.category}\` → **\`${classification.regulatoryMode}\`** (${
        classification.article77Mandatory
          ? "Article 77 mandatory Digital Battery Passport (NO 2 kWh exemption for LMT)"
          : "Article 13(6) permanent QR code + Annex VI statutory view"
      })`,
      `- **Canonical GS1 Digital Link Path**: \`${canonicalPath}\``,
      `- **Deadlines**: Pre-CNY Print Cutoff \`${PRE_CNY_PRINT_LOCK_DEADLINE}\` (**T-${Math.max(
        0,
        daysToPrintCutoff
      )}d**) · EU Enforcement \`${EU_BATTERY_ART77_ENFORCEMENT_DATE}\` (**T-${Math.max(
        0,
        daysToArt77
      )}d**)`,
      "",
      "| Risk / Cost Factor | Unverified RGB QR / Dynamic Shortlink | SiteReady `$79` Pre-Shipment Lock (`LOCK_79`) |",
      "| --- | --- | --- |",
      "| **Print Readability** | 4-color RGB black smudges on cartons/nameplates | Pure-black **CMYK K100 (`0 0 0 1 setcmykcolor`) EPS + PDF**, >=12mm + 4-module quiet zone |",
      "| **EU Privacy (TDDDG § 25)** | Main storefront URLs leak `_ga` / Shopify cookies | Isolated EU (`weur`) zero-cookie, zero-GA4 `/01/*` compliance route |",
      "| **Pending Lab Reports** | Delays shipment or risks fabricated metrics | Lock GS1 URI now; keep pending carbon/recycled fields honestly `null` + `missing_reason` |",
      `| **Financial Exposure** | ${units.toLocaleString("en-US")}-unit carton/label scrap & customs hold (**EUR 3k–15k+**) | **\`$79\` one-time lock** (100% credited toward \`$420\` Single / \`$1,420\` Pro annual hosting) |`,
      "| **Portability / Exit** | Vendor shortlink lock-in | Customer **BYOC CNAME** + standalone Cloudflare Worker `.zip` Escape Hatch export |",
      "",
      `- **Pre-Lock Checkout & Print Pack**: ${ctaUrl}`,
      ""
    );
  }

  lines.push(`> **Legal & Liability Boundary**: ${TECHNICAL_COMPILER_DISCLAIMER}`, "");
  return lines.join("\n");
}
