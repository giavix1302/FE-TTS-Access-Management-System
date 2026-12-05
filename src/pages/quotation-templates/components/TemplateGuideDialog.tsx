import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check, Copy, Info, Loader2, RefreshCw, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  MobileSheetDialog,
  MobileSheetContent,
  MobileSheetFullscreenHeader,
  MobileSheetTitle,
} from "@/components/shared/MobileSheet";
import { AppTooltip } from "@/components/shared/AppTooltip";
import { getTemplateVariables } from "@/api/quotation-templates.api";
import { copyText } from "@/utils/clipboard";
import { matchesSearch } from "@/utils/serviceCatalog";
import { QUERY_KEYS } from "@/utils/queryKeys";
import { cn } from "@/lib/utils";
import type { TemplateVariable, TemplateVariableCatalog } from "@/types/quotation.types";

const TITLE = "Hướng dẫn soạn mẫu báo giá";

// BE trả `group` là tiền tố biến ("kh", "cty", "nh"…) → đổi sang nhãn tiếng Việt.
// Nhóm lạ (hoặc BE đã trả sẵn nhãn) giữ nguyên.
const GROUP_LABELS: Record<string, string> = {
  bg: "Báo giá",
  bao_gia: "Báo giá",
  kh: "Khách hàng",
  cty: "Công ty",
  nh: "Ngân hàng",
  dong: "Dòng dịch vụ",
  dong_xe: "Dòng dịch vụ",
  dong_khac: "Dòng dịch vụ",
};
const groupLabel = (group: string) => GROUP_LABELS[group.trim().toLowerCase()] ?? group;

// "Số CCCD (cá nhân)" → mô tả "Số CCCD" + nhãn "Cá nhân"
const AUDIENCE_RE = /\s*\((cá nhân|doanh nghiệp)\)\s*$/i;
function splitAudience(description: string) {
  const m = description.match(AUDIENCE_RE);
  if (!m) return { text: description, audience: undefined };
  const audience = m[1].toLowerCase() === "cá nhân" ? "Cá nhân" : "Doanh nghiệp";
  return { text: description.replace(AUDIENCE_RE, ""), audience };
}

// ─── Phần tử dùng chung ───────────────────────────────────────────────────────

function Code({ children, className }: { children: string; className?: string }) {
  return (
    <code
      className={cn(
        "rounded bg-bg-page px-1.5 py-0.5 font-mono text-[length:var(--fs-sm)] text-text-primary break-all",
        className,
      )}
    >
      {children}
    </code>
  );
}

/** Chip biến bấm để sao chép. Không có clipboard API (HTTP qua IP LAN) → bôi đen sẵn để Ctrl+C */
function CopyChip({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const codeRef = useRef<HTMLElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const handleCopy = async () => {
    if (await copyText(text)) {
      setCopied(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1500);
      return;
    }
    const node = codeRef.current;
    const selection = window.getSelection();
    if (node && selection) {
      const range = document.createRange();
      range.selectNodeContents(node);
      selection.removeAllRanges();
      selection.addRange(range);
    }
    toast.info("Không sao chép tự động được — đã bôi đen sẵn, nhấn Ctrl+C");
  };

  return (
    <AppTooltip content={copied ? "Đã sao chép" : "Bấm để sao chép"}>
      <button
        type="button"
        aria-label={`Sao chép ${text}`}
        onClick={handleCopy}
        className={cn(
          "group inline-flex max-w-full cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 text-left transition-colors",
          copied
            ? "border-success bg-success-light"
            : "border-border bg-bg-page hover:border-primary hover:bg-primary-light",
        )}
      >
        <code
          ref={codeRef}
          className="font-mono text-[length:var(--fs-sm)] text-text-primary break-all group-hover:text-primary"
        >
          {text}
        </code>
        {copied ? (
          <Check className="h-3.5 w-3.5 shrink-0 text-success" />
        ) : (
          <Copy className="h-3.5 w-3.5 shrink-0 text-text-secondary group-hover:text-primary" />
        )}
      </button>
    </AppTooltip>
  );
}

function Card({ title, aside, children }: { title: ReactNode; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="overflow-hidden rounded-lg border border-border">
      <header className="flex items-center justify-between gap-2 border-b border-border bg-bg-page px-4 py-2.5">
        <h3 className="text-[length:var(--fs-base)] font-semibold text-text-primary">{title}</h3>
        {aside}
      </header>
      {children}
    </section>
  );
}

/** Hàng 2 cột: trái = biến (cố định 15rem từ sm), phải = giải thích */
function Row({ left, children }: { left: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5 px-4 py-2.5 sm:flex-row sm:items-start sm:gap-4">
      <div className="flex min-w-0 flex-col items-start gap-1 sm:w-60 sm:shrink-0">{left}</div>
      <div className="min-w-0 flex-1 sm:pt-1">{children}</div>
    </div>
  );
}

function Example({ children }: { children: ReactNode }) {
  return (
    <p className="mt-0.5 text-[length:var(--fs-sm)] text-text-secondary">
      <span className="font-medium">Ví dụ:</span> {children}
    </p>
  );
}

function Note({ children, tone = "info" }: { children: ReactNode; tone?: "info" | "warning" }) {
  return (
    <div
      className={cn(
        "flex gap-2 rounded-lg px-3 py-2.5",
        tone === "warning" ? "bg-warning-light text-text-primary" : "bg-info-light text-text-primary",
      )}
    >
      <Info className={cn("mt-0.5 h-4 w-4 shrink-0", tone === "warning" ? "text-warning" : "text-info")} />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

// ─── Tab: Biến dữ liệu ────────────────────────────────────────────────────────

function VariablesTab({ variables, onGoToLines }: { variables: TemplateVariable[]; onGoToLines: () => void }) {
  const [search, setSearch] = useState("");
  const [activeGroup, setActiveGroup] = useState<string | null>(null);

  // Nhóm theo nhãn (dong / dong_xe / dong_khac gộp chung), giữ thứ tự BE trả
  const groups = useMemo(() => {
    const map = new Map<string, TemplateVariable[]>();
    variables.forEach((v) => {
      const label = groupLabel(v.group);
      map.set(label, [...(map.get(label) ?? []), v]);
    });
    return [...map.entries()];
  }, [variables]);

  const visible = useMemo(
    () =>
      groups
        .filter(([label]) => !activeGroup || label === activeGroup)
        .map(([label, items]) => [
          label,
          items.filter((v) => matchesSearch(`${v.name} ${v.description} ${v.example ?? ""}`, search)),
        ] as const)
        .filter(([, items]) => items.length > 0),
    [groups, activeGroup, search],
  );

  return (
    <div className="space-y-4">
      <div className="space-y-2.5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-secondary" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm biến theo tên hoặc ý nghĩa (vd: mã số thuế, kh.ten)"
            className="pl-9 pr-9"
          />
          {search && (
            <button
              type="button"
              aria-label="Xóa tìm kiếm"
              onClick={() => setSearch("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer rounded p-1 text-text-secondary hover:bg-primary-light hover:text-primary"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {[null, ...groups.map(([label]) => label)].map((label) => {
            const active = activeGroup === label;
            const count = label
              ? (groups.find(([l]) => l === label)?.[1].length ?? 0)
              : variables.length;
            return (
              <button
                key={label ?? "__all"}
                type="button"
                onClick={() => setActiveGroup(label)}
                className={cn(
                  "cursor-pointer rounded-full border px-3 py-1 text-[length:var(--fs-sm)] font-medium transition-colors",
                  active
                    ? "border-primary bg-primary text-white"
                    : "border-border text-text-secondary hover:bg-primary-light hover:text-primary",
                )}
              >
                {label ?? "Tất cả"}
                <span className={cn("ml-1.5", active ? "text-white/80" : "text-text-secondary/70")}>{count}</span>
              </button>
            );
          })}
        </div>
      </div>

      {visible.length === 0 ? (
        <p className="py-10 text-center">Không có biến nào khớp “{search.trim()}”</p>
      ) : (
        visible.map(([label, items]) => {
          // Biến nhóm Báo giá không có tiền tố (so_bao_gia, tong_tien…)
          const prefixes = [...new Set(items.filter((v) => v.name.includes(".")).map((v) => v.name.split(".")[0]))];
          return (
            <Card
              key={label}
              title={label}
              aside={
                <span className="flex flex-wrap justify-end gap-1">
                  {prefixes.map((p) => (
                    <Code key={p} className="bg-background text-text-secondary">{`${p}.`}</Code>
                  ))}
                </span>
              }
            >
              <div className="divide-y divide-border">
                {items.map((v) => {
                  const { text, audience } = splitAudience(v.description);
                  return (
                    <Row key={v.name} left={<CopyChip text={`{{${v.name}}}`} />}>
                      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-text-primary">
                        {text}
                        {audience && (
                          <span
                            className={cn(
                              "rounded-full px-2 py-0.5 text-[length:var(--fs-xs)] font-medium leading-none",
                              audience === "Cá nhân"
                                ? "bg-accent-light text-warning"
                                : "bg-primary-light text-primary",
                            )}
                          >
                            {audience}
                          </span>
                        )}
                      </p>
                      {v.example && <Example>{v.example}</Example>}
                    </Row>
                  );
                })}
              </div>
            </Card>
          );
        })
      )}

      <Note>
        Biến của từng dòng dịch vụ (<Code>{"{{dong_xe.…}}"}</Code>, <Code>{"{{dong_khac.…}}"}</Code>,{" "}
        <Code>{"{{dong.…}}"}</Code>) nằm ở tab{" "}
        <button
          type="button"
          onClick={onGoToLines}
          className="cursor-pointer font-medium text-primary underline-offset-2 hover:underline"
        >
          Bảng dòng dịch vụ
        </button>
        .
      </Note>
    </div>
  );
}

// ─── Tab: Định dạng & khối điều kiện ──────────────────────────────────────────

function FormattingTab({ catalog }: { catalog: TemplateVariableCatalog }) {
  const firstBlock = catalog.blocks[0]?.name;
  return (
    <div className="space-y-5">
      {catalog.filters.length > 0 && (
        <div className="space-y-2.5">
          <p>
            <span className="font-medium text-text-primary">Bộ lọc</span> đổi cách hiển thị giá trị. Thêm ngay sau tên
            biến bằng dấu <Code>|</Code>, ví dụ <Code>{"{{kh.ten|hoa}}"}</Code>.
          </p>
          <Card title="Bộ lọc">
            <div className="divide-y divide-border">
              {catalog.filters.map((f) => (
                <Row key={f.name} left={<CopyChip text={`|${f.name}`} />}>
                  <p className="text-text-primary">{f.description}</p>
                  {f.example && <Example>{f.example}</Example>}
                </Row>
              ))}
            </div>
          </Card>
        </div>
      )}

      {catalog.blocks.length > 0 && (
        <div className="space-y-2.5">
          <p>
            <span className="font-medium text-text-primary">Khối theo loại khách hàng</span>: nội dung giữa cặp mở /
            đóng chỉ được giữ lại khi khách đúng loại, ngược lại bị xóa khỏi file.
          </p>
          <Note tone="warning">
            Mỗi dấu mở <Code>{"{{#…}}"}</Code> và đóng <Code>{"{{/…}}"}</Code> phải{" "}
            <span className="font-medium">đứng riêng 1 dòng</span>, và không lồng khối này vào khối khác.
          </Note>
          <Card title="Khối điều kiện">
            <div className="divide-y divide-border">
              {catalog.blocks.map((b) => (
                <Row
                  key={b.name}
                  left={
                    <>
                      <CopyChip text={`{{#${b.name}}}`} />
                      <span className="pl-2 text-[length:var(--fs-xs)] text-text-disabled">… nội dung …</span>
                      <CopyChip text={`{{/${b.name}}}`} />
                    </>
                  }
                >
                  <p className="text-text-primary">{b.description}</p>
                </Row>
              ))}
            </div>
          </Card>

          {firstBlock && (
            <div className="space-y-1.5">
              <p className="font-medium text-text-primary">Ví dụ trong file Word:</p>
              <pre className="overflow-x-auto rounded-lg border border-border bg-bg-page px-4 py-3 font-mono text-[length:var(--fs-sm)] leading-relaxed text-text-primary">
                {[
                  `{{#${firstBlock}}}`,
                  firstBlock === "ca_nhan"
                    ? "Kính gửi: Ông/Bà {{kh.ten}} — CCCD: {{kh.cccd}}"
                    : "Kính gửi: {{kh.ten|hoa}} — MST: {{kh.mst}}",
                  `{{/${firstBlock}}}`,
                ].join("\n")}
              </pre>
            </div>
          )}
        </div>
      )}

      {catalog.filters.length === 0 && catalog.blocks.length === 0 && (
        <p className="py-10 text-center">Chưa có bộ lọc hay khối điều kiện nào</p>
      )}
    </div>
  );
}

// ─── Tab: Bảng dòng dịch vụ ───────────────────────────────────────────────────

// Bảng minh họa theo mẫu DIBAO thật (BE: QuotationTemplateEngineTests) — dòng xe 6 ô, dòng khác gộp
// Số lượng + Thời gian thành 1 ô vì dịch vụ khác thường không có thời gian thuê
function LineTableExample() {
  const cell = "border border-border px-2 py-1.5 align-top font-mono text-[length:var(--fs-xs)] text-text-primary";
  const head =
    "border border-border bg-bg-page px-2 py-1.5 text-left text-[length:var(--fs-xs)] font-medium text-text-secondary";
  const total = "border border-border px-2 py-1.5 text-right text-[length:var(--fs-xs)] font-medium text-text-primary";
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] border-collapse">
        <thead>
          <tr>
            <th className={head}>STT</th>
            <th className={head}>Loại xe</th>
            <th className={head}>Đơn giá thuê</th>
            <th className={head}>Số lượng xe</th>
            <th className={head}>Thời gian thuê</th>
            <th className={head}>Thành tiền</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className={cell}>{"{{dong_xe.stt}}"}</td>
            <td className={cell}>
              {"{{dong_xe.dich_vu}}"}
              <br />
              {"{{dong_xe.ghi_chu}}"}
            </td>
            <td className={cell}>{"{{dong_xe.don_gia}}đ/{{dong_xe.don_vi}}"}</td>
            <td className={cell}>{"{{dong_xe.so_luong|2so}}"}</td>
            <td className={cell}>{"{{dong_xe.thoi_gian|2so}} {{dong_xe.don_vi|thuong}}"}</td>
            <td className={cell}>{"{{dong_xe.thanh_tien}}"}</td>
          </tr>
          <tr>
            <td className={cell}>{"{{dong_khac.stt}}"}</td>
            <td className={cell}>
              {"{{dong_khac.dich_vu}}"}
              <br />
              {"{{dong_khac.ghi_chu}}"}
            </td>
            <td className={cell}>{"{{dong_khac.don_gia}}đ/{{dong_khac.don_vi}}"}</td>
            <td className={cell} colSpan={2}>
              {"{{dong_khac.so_luong|2so}} {{dong_khac.don_vi|thuong}}"}
            </td>
            <td className={cell}>{"{{dong_khac.thanh_tien}}"}</td>
          </tr>
          <tr>
            <td className={total} colSpan={5}>
              TỔNG TRƯỚC THUẾ
            </td>
            <td className={cell}>{"{{tam_tinh}}"}</td>
          </tr>
          <tr>
            <td className={total} colSpan={5}>
              THUẾ GTGT <span className="font-mono font-normal">{"{{vat_phan_tram}}"}</span>%
            </td>
            <td className={cell}>{"{{vat}}"}</td>
          </tr>
          <tr>
            <td className={total} colSpan={5}>
              TỔNG CỘNG
            </td>
            <td className={cell}>{"{{tong_tien}}"}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

const ROW_PREFIX_ORDER = ["dong_xe", "dong_khac", "dong"];

/** Trường của 1 dòng — BE trả `rowFields` không kèm tiền tố, mọi tiền tố đều có đủ các trường này */
function RowFieldsCard({ catalog }: { catalog: TemplateVariableCatalog }) {
  const fields = catalog.rowFields ?? [];
  // dong_xe → dong_khac → dong (thứ tự hay dùng); tiền tố lạ của BE xếp cuối
  const prefixes = useMemo(() => {
    const fromBe = (catalog.rowPrefixes ?? []).map((p) => p.prefix);
    const rank = (p: string) => (ROW_PREFIX_ORDER.includes(p) ? ROW_PREFIX_ORDER.indexOf(p) : 99);
    return [...(fromBe.length > 0 ? fromBe : ROW_PREFIX_ORDER)].sort((a, b) => rank(a) - rank(b));
  }, [catalog.rowPrefixes]);
  const [prefix, setPrefix] = useState(prefixes[0]);

  if (fields.length === 0) return null;
  const description = catalog.rowPrefixes?.find((p) => p.prefix === prefix)?.description;

  return (
    <Card
      title="Trường của mỗi dòng"
      aside={
        <div className="flex shrink-0 rounded-md border border-border bg-background p-0.5">
          {prefixes.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPrefix(p)}
              className={cn(
                "cursor-pointer rounded px-2 py-0.5 font-mono text-[length:var(--fs-xs)] transition-colors",
                p === prefix ? "bg-primary text-white" : "text-text-secondary hover:bg-primary-light hover:text-primary",
              )}
            >
              {p}
            </button>
          ))}
        </div>
      }
    >
      <p className="border-b border-border px-4 py-2">
        Cả {prefixes.length} tiền tố đều có đủ các trường dưới đây — chọn tiền tố ở góc phải để sao chép đúng tên.
        {description && (
          <>
            {" "}
            <Code>{prefix}</Code>: {description}.
          </>
        )}
      </p>
      <div className="divide-y divide-border">
        {fields.map((f) => (
          <Row key={f.name} left={<CopyChip text={`{{${prefix}.${f.name}}}`} />}>
            <p className="text-text-primary">{f.description}</p>
            {f.example && <Example>{f.example}</Example>}
          </Row>
        ))}
      </div>
    </Card>
  );
}

function LineTableTab({ catalog }: { catalog?: TemplateVariableCatalog }) {
  return (
    <div className="space-y-4">
      <p>
        Trong bảng của file Word, tạo <span className="font-medium text-text-primary">hàng khuôn</span> chứa biến dòng.
        Khi sinh file, mỗi dòng báo giá được nhân bản từ hàng khuôn, cột <Code>stt</Code> tự đánh 1, 2, 3…
      </p>

      <div className="grid gap-3 md:grid-cols-2">
        <div className="space-y-2 rounded-lg border border-border p-4">
          <p className="font-semibold text-text-primary">Cách 1 — 1 hàng chung</p>
          <p>
            Dùng <Code>{"{{dong.*}}"}</Code> cho mọi dịch vụ. Đơn giản, phù hợp khi mọi dòng có cùng số cột.
          </p>
        </div>
        <div className="space-y-2 rounded-lg border border-border p-4">
          <p className="font-semibold text-text-primary">Cách 2 — 2 hàng riêng</p>
          <p>
            <Code>{"{{dong_xe.*}}"}</Code> cho dịch vụ thuê xe (dịch vụ cho phép gán xe),{" "}
            <Code>{"{{dong_khac.*}}"}</Code> cho dịch vụ khác (vận chuyển, nhân công…). Mỗi hàng giữ nguyên ô gộp riêng
            nên có thể khác số cột.
          </p>
        </div>
      </div>

      <Note tone="warning">
        Với cách 2: phải có <span className="font-medium">đủ cả 2 hàng</span>, nằm cùng 1 bảng, mỗi hàng chỉ dùng 1 loại
        tiền tố và không dùng chung với <Code>{"{{dong.*}}"}</Code>.
      </Note>

      {catalog && <RowFieldsCard catalog={catalog} />}

      <div className="space-y-1.5">
        <p className="font-medium text-text-primary">Ví dụ (mẫu DIBAO, cách 2):</p>
        <LineTableExample />
      </div>

      <ul className="list-disc space-y-1 pl-5">
        <li>
          <Code>don_vi</Code> nên ghép vào ô khác thay vì để cột riêng:{" "}
          <Code>{"{{dong_xe.don_gia}}đ/{{dong_xe.don_vi}}"}</Code> cho ra 700.000đ/Ngày;{" "}
          <Code>{"{{dong_xe.thoi_gian|2so}} {{dong_xe.don_vi|thuong}}"}</Code> cho ra 01 ngày.
        </li>
        <li>
          Dịch vụ khác thường không có thời gian thuê (<Code>thoi_gian</Code> rỗng), nên gộp ô Số lượng + Thời gian, ghép
          đơn vị vào số lượng: <Code>{"{{dong_khac.so_luong|2so}} {{dong_khac.don_vi|thuong}}"}</Code> cho ra 02 chuyến.
        </li>
        <li>
          Để <Code>ghi_chu</Code> ở đoạn riêng (Enter xuống dòng): dòng không có ghi chú thì đoạn đó tự bị xóa. Gõ chung
          với chữ khác (vd “Ghi chú: …”) thì phần chữ vẫn còn lại.
        </li>
      </ul>
    </div>
  );
}

// ─── Dialog ───────────────────────────────────────────────────────────────────

const TAB_TRIGGER =
  "cursor-pointer gap-1.5 rounded-none border-b-2 border-transparent px-3 py-2.5 text-[length:var(--fs-base)] font-medium text-text-secondary data-[state=active]:border-primary data-[state=active]:bg-background data-[state=active]:text-primary data-[state=active]:shadow-none";

interface TemplateGuideDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function TemplateGuideDialog({ open, onOpenChange }: TemplateGuideDialogProps) {
  const [tab, setTab] = useState("variables");

  // Danh mục biến chỉ đổi khi BE deploy → cache suốt phiên
  const { data, isLoading, isError, isFetching, refetch } = useQuery({
    queryKey: QUERY_KEYS.quotationTemplates.variables(),
    queryFn: getTemplateVariables,
    enabled: open,
    staleTime: Infinity,
    meta: { silentError: true },
  });
  const catalog = data?.data;

  const catalogState = isLoading ? (
    <div className="flex items-center justify-center gap-2 py-16">
      <Loader2 className="h-5 w-5 animate-spin" /> Đang tải danh mục biến...
    </div>
  ) : isError || !catalog ? (
    <div className="flex flex-col items-center gap-2 py-16">
      <p>Không tải được danh mục biến</p>
      <Button size="sm" variant="outline" className="cursor-pointer" disabled={isFetching} onClick={() => refetch()}>
        <RefreshCw className={cn("mr-1 h-4 w-4", isFetching && "animate-spin")} />
        Thử lại
      </Button>
    </div>
  ) : null;

  return (
    <MobileSheetDialog open={open} onOpenChange={onOpenChange}>
      <MobileSheetContent
        mobileVariant="fullscreen"
        title={TITLE}
        className="sm:flex sm:h-[85vh] sm:max-w-4xl sm:flex-col sm:gap-0 sm:overflow-hidden sm:p-0"
      >
        <MobileSheetFullscreenHeader title={TITLE} />

        {/* Phần đầu cố định — chỉ vùng nội dung tab cuộn */}
        <div className="shrink-0 space-y-3 px-4 pt-4 sm:px-6 sm:pt-6">
          <MobileSheetTitle className="hidden pr-8 sm:block">{TITLE}</MobileSheetTitle>
          <ol className="grid gap-2 text-[length:var(--fs-sm)] text-text-secondary sm:grid-cols-3">
            {[
              <>Soạn file Word (.docx) như báo giá bình thường — logo, con dấu, định dạng được giữ nguyên.</>,
              <>
                Chỗ cần điền gõ biến trong ngoặc nhọn, vd <Code>{"{{kh.ten}}"}</Code>. Bấm vào biến bên dưới để sao chép.
              </>,
              <>Tải mẫu lên — hệ thống kiểm tra và gợi ý nếu gõ sai tên biến. Dùng “Xem thử” để kiểm tra kết quả.</>,
            ].map((content, i) => (
              <li key={i} className="flex gap-2 rounded-lg bg-bg-page px-3 py-2">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary text-[length:var(--fs-xs)] font-semibold text-white">
                  {i + 1}
                </span>
                <span className="min-w-0">{content}</span>
              </li>
            ))}
          </ol>
        </div>

        <Tabs value={tab} onValueChange={setTab} className="flex min-h-0 flex-1 flex-col">
          <TabsList className="mt-3 h-auto w-full shrink-0 justify-start gap-1 overflow-x-auto rounded-none border-b border-border bg-transparent p-0 px-4 sm:px-6">
            <TabsTrigger value="variables" className={TAB_TRIGGER}>
              Biến dữ liệu
              {catalog && (
                <span className="rounded-full bg-primary-light px-1.5 py-0.5 text-[length:var(--fs-xs)] font-semibold leading-none text-primary">
                  {catalog.variables.length}
                </span>
              )}
            </TabsTrigger>
            <TabsTrigger value="formatting" className={TAB_TRIGGER}>
              Định dạng & khối điều kiện
            </TabsTrigger>
            <TabsTrigger value="lines" className={TAB_TRIGGER}>
              Bảng dòng dịch vụ
            </TabsTrigger>
          </TabsList>

          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 text-[length:var(--fs-sm)] text-text-secondary sm:px-6 sm:pb-6">
            <TabsContent value="variables" className="mt-0">
              {catalogState ?? (
                <VariablesTab variables={catalog!.variables} onGoToLines={() => setTab("lines")} />
              )}
            </TabsContent>
            <TabsContent value="formatting" className="mt-0">
              {catalogState ?? <FormattingTab catalog={catalog!} />}
            </TabsContent>
            <TabsContent value="lines" className="mt-0">
              <LineTableTab catalog={catalog} />
            </TabsContent>
          </div>
        </Tabs>
      </MobileSheetContent>
    </MobileSheetDialog>
  );
}
