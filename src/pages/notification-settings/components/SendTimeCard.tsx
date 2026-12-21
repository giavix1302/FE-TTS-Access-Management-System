import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AppTooltip } from "@/components/shared/AppTooltip";
import { getNotificationSettings, updateNotificationSettings } from "@/api/notifications.api";
import { getApiErrorMessage } from "@/utils/apiError";
import { formatDate, todayInVietnam } from "@/utils/format";
import { QUERY_KEYS } from "@/utils/queryKeys";

const pad = (n: number) => String(n).padStart(2, "0");
const HOURS = Array.from({ length: 24 }, (_, i) => pad(i));
const MINUTES = Array.from({ length: 60 }, (_, i) => pad(i));

function TimePartSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label={label} className="w-20 cursor-pointer border-border">
        <SelectValue />
      </SelectTrigger>
      <SelectContent className="max-h-60">
        {options.map((option) => (
          <SelectItem key={option} value={option} className="cursor-pointer">
            {option}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Giờ gửi chung của mọi loại nhắc theo ngày (HH:mm, giờ Việt Nam) */
export function SendTimeCard() {
  const queryClient = useQueryClient();
  const settings = useQuery({
    queryKey: QUERY_KEYS.notificationSettings,
    queryFn: getNotificationSettings,
    refetchOnMount: "always",
    meta: { silentError: true },
  });
  // null = chưa sửa, hiện giờ đang lưu
  const [draft, setDraft] = useState<string | null>(null);

  const { mutate, isPending } = useMutation({
    mutationFn: updateNotificationSettings,
    onSuccess: (data) => {
      queryClient.setQueryData(QUERY_KEYS.notificationSettings, data);
      setDraft(null);
      toast.success("Đã lưu giờ gửi");
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const saved = settings.data?.sendTime;
  const value = draft ?? saved ?? "";
  const [hour, minute] = value.split(":");
  const isDirty = draft !== null && draft !== saved;
  const lastRunDate = settings.data?.lastRunDate;

  return (
    <section className="rounded-lg border border-border bg-bg-card">
      <div className="flex items-center gap-2 border-b border-border px-5 py-3">
        <Clock size={16} className="text-primary" />
        <h2 className="text-[length:var(--fs-base)] font-semibold text-text-primary">Giờ gửi nhắc theo ngày</h2>
      </div>

      <div className="flex flex-col gap-2 p-5">
        {settings.data ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <TimePartSelect label="Giờ" value={hour} options={HOURS} onChange={(h) => setDraft(`${h}:${minute}`)} />
              <span className="font-semibold text-text-secondary">:</span>
              <TimePartSelect label="Phút" value={minute} options={MINUTES} onChange={(m) => setDraft(`${hour}:${m}`)} />
              <AppTooltip content={isDirty ? undefined : "Chưa thay đổi giờ gửi"}>
                <Button
                  type="button"
                  className="cursor-pointer bg-primary text-white hover:bg-primary-dark"
                  disabled={!isDirty || isPending}
                  onClick={() => mutate(value)}
                >
                  {isPending ? "Đang lưu..." : "Lưu giờ gửi"}
                </Button>
              </AppTooltip>
            </div>
            <p className="text-[length:var(--fs-body)] text-text-secondary">
              Giờ Việt Nam, dùng chung cho mọi loại nhắc theo ngày. Mỗi ngày chỉ gửi một lượt.
              {lastRunDate && ` Lần gửi gần nhất: ${formatDate(lastRunDate)}.`}
            </p>
            {lastRunDate === todayInVietnam() && (
              <p className="text-[length:var(--fs-body)] text-warning">Hôm nay đã gửi, giờ mới áp dụng từ ngày mai.</p>
            )}
          </>
        ) : settings.isError ? (
          <div className="flex flex-wrap items-center gap-3 text-[length:var(--fs-body)] text-text-secondary">
            Không tải được giờ gửi
            <Button type="button" variant="outline" size="sm" className="cursor-pointer" onClick={() => settings.refetch()}>
              Thử lại
            </Button>
          </div>
        ) : (
          <p className="text-[length:var(--fs-body)] text-text-secondary">Đang tải...</p>
        )}
      </div>
    </section>
  );
}
