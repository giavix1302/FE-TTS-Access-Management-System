import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Download, FolderOpen, Link2, Unlink } from "lucide-react";
import { AppTooltip } from "@/components/shared/AppTooltip";
import { ConfirmModal } from "@/components/shared/ConfirmModal";
import { PreviewModal } from "@/components/shared/FileCard";
import { Pagination } from "@/components/shared/Pagination";
import { Button } from "@/components/ui/button";
import { getContractDriveLinks, unlinkDriveItem } from "@/api/drive.api";
import { useDriveFile } from "@/hooks/useDriveFile";
import { useDriveListing } from "@/hooks/useDriveListing";
import { AttachDriveItemsDialog } from "@/pages/contracts/components/AttachDriveItemsDialog";
import { DriveBreadcrumb } from "@/pages/drive/components/DriveBreadcrumb";
import { DriveItemList, type DriveColumn } from "@/pages/drive/components/DriveItemList";
import { DriveLocation } from "@/pages/drive/components/DriveLocation";
import { getApiErrorMessage } from "@/utils/apiError";
import { formatDriveSize, isDriveGoneError } from "@/utils/drive";
import { formatDateTime } from "@/utils/format";
import { QUERY_KEYS } from "@/utils/queryKeys";
import type { DriveFolderRef, DriveItem, DriveLink } from "@/types/drive.types";

const ICON_BUTTON = "h-8 w-8 cursor-pointer p-0 text-text-secondary hover:bg-primary-light hover:text-primary";
const ROOT_LABEL = "Tài liệu khác";

type DriveFileActions = ReturnType<typeof useDriveFile>;

function DownloadButton({ item, file }: { item: DriveItem; file: DriveFileActions }) {
  return (
    <AppTooltip content="Tải về">
      <Button
        variant="ghost"
        size="sm"
        aria-label={`Tải về ${item.name}`}
        disabled={file.busyId === item.id}
        className={ICON_BUTTON}
        onClick={() => void file.download(item.id)}
      >
        <Download size={14} />
      </Button>
    </AppTooltip>
  );
}

const FOLDER_COLUMNS: DriveColumn<DriveItem>[] = [
  { header: "Dung lượng", width: 120, mobile: true, render: (i) => formatDriveSize(i) },
  { header: "Cập nhật", width: 156, mobile: true, render: (i) => formatDateTime(i.updatedAt) },
];

// Nội dung hiện tại của thư mục đã gắn (chỉ xem) — mount lại theo `key` khi đổi thư mục
function LinkedFolderContent({
  path,
  onNavigate,
  file,
}: {
  path: DriveFolderRef[];
  onNavigate: (path: DriveFolderRef[]) => void;
  file: DriveFileActions;
}) {
  const listing = useDriveListing(path.at(-1)?.id);
  return (
    <>
      <DriveItemList
        items={listing.items}
        columns={FOLDER_COLUMNS}
        query={listing.query}
        busyId={file.busyId}
        onOpen={(item) =>
          item.kind === "folder" ? onNavigate([...path, { id: item.id, name: item.name }]) : void file.openFile(item.id)
        }
        renderActions={(item) => item.kind === "file" && <DownloadButton item={item} file={file} />}
        empty={{ title: "Thư mục trống" }}
        errorAction={
          <Button size="sm" className="cursor-pointer" onClick={() => onNavigate([])}>
            Quay lại
          </Button>
        }
      />
      {listing.items.length > 0 && (
        <Pagination
          pageIndex={listing.pageIndex}
          totalPages={listing.totalPages}
          onPageChange={listing.setPageIndex}
        />
      )}
    </>
  );
}

// Danh sách hiển thị theo `item`; `linkId` để gỡ (BE nhận id của link, không phải của item)
interface LinkedRow extends DriveItem {
  linkId: string;
  link: DriveLink;
}

const LINK_COLUMNS: DriveColumn<LinkedRow>[] = [
  { header: "Vị trí trong kho", width: 240, mobile: true, render: (r) => <DriveLocation path={r.path} /> },
  { header: "Dung lượng", width: 120, render: (r) => formatDriveSize(r) },
  { header: "Gắn lúc", width: 156, mobile: true, render: (r) => formatDateTime(r.link.linkedAt) },
  { header: "Người gắn", width: 150, mobile: true, render: (r) => r.link.linkedBy?.fullName },
];

/** Tab Tài liệu khác: file / thư mục trong kho gắn vào HĐ. Không upload ở đây; HĐ đã đóng vẫn gắn / gỡ được */
export function DriveLinksTab({
  contractId,
  canEdit,
  scopeReason,
}: {
  contractId: string;
  canEdit: boolean;
  scopeReason?: string;
}) {
  const queryClient = useQueryClient();
  const file = useDriveFile();
  // Thư mục đang mở, bắt đầu từ thư mục đã gắn. [] = danh sách đã gắn
  const [path, setPath] = useState<DriveFolderRef[]>([]);
  const [attaching, setAttaching] = useState(false);
  const [unlinking, setUnlinking] = useState<LinkedRow | null>(null);

  const query = useQuery({
    queryKey: QUERY_KEYS.drive.contractLinks(contractId),
    queryFn: () => getContractDriveLinks(contractId),
    staleTime: 0,
    meta: { silentError: true },
  });
  const rows: LinkedRow[] = (query.data?.data ?? []).map((link) => ({ ...link.item, linkId: link.id, link }));

  const unlinkMutation = useMutation({
    mutationFn: (row: LinkedRow) => unlinkDriveItem(contractId, row.linkId),
    onSuccess: (_, row) => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.drive.contractLinks(contractId) });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.contracts.history(contractId) });
      toast.success(`Đã gỡ “${row.name}” khỏi hợp đồng`);
      setUnlinking(null);
    },
    onError: (err) => {
      toast.error(getApiErrorMessage(err));
      if (isDriveGoneError(err)) {
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.drive.contractLinks(contractId) });
      }
      setUnlinking(null);
    },
  });

  const currentFolder = path.at(-1);
  const attachButton = canEdit && (
    <AppTooltip content={scopeReason}>
      <Button
        size="sm"
        className="cursor-pointer gap-1.5"
        disabled={!!scopeReason || !query.data}
        onClick={() => setAttaching(true)}
      >
        <Link2 size={14} />
        Gắn tài liệu
      </Button>
    </AppTooltip>
  );

  return (
    <div className="rounded-lg border border-border bg-bg-card">
      <div className="flex min-h-[57px] flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-3">
        {currentFolder ? (
          <>
            <DriveBreadcrumb
              rootLabel={ROOT_LABEL}
              path={path}
              onSelect={(index) => setPath(path.slice(0, index + 1))}
              className="basis-full sm:flex-1 sm:basis-0"
            />
            <Button asChild size="sm" variant="outline" className="cursor-pointer gap-1.5 border-border">
              <Link to={`/drive?folder=${currentFolder.id}`}>
                <FolderOpen size={14} />
                Mở trong kho
              </Link>
            </Button>
          </>
        ) : (
          <>
            <span className="font-medium text-text-primary">{ROOT_LABEL}</span>
            {attachButton}
          </>
        )}
      </div>

      <div className="flex flex-col gap-3 p-3 sm:p-5">
        {currentFolder ? (
          <LinkedFolderContent key={currentFolder.id} path={path} onNavigate={setPath} file={file} />
        ) : (
          <DriveItemList
            items={rows}
            columns={LINK_COLUMNS}
            query={query}
            busyId={file.busyId}
            onOpen={(row) =>
              row.kind === "folder" ? setPath([{ id: row.id, name: row.name }]) : void file.openFile(row.id)
            }
            renderActions={(row) => (
              <div className="flex shrink-0 items-center gap-1">
                {row.kind === "file" && <DownloadButton item={row} file={file} />}
                {canEdit && (
                  <AppTooltip content={scopeReason ?? "Gỡ khỏi hợp đồng"}>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Gỡ ${row.name}`}
                      disabled={!!scopeReason}
                      className="h-8 w-8 cursor-pointer p-0 text-text-secondary hover:bg-error hover:text-white"
                      onClick={() => setUnlinking(row)}
                    >
                      <Unlink size={14} />
                    </Button>
                  </AppTooltip>
                )}
              </div>
            )}
            empty={{
              title: "Chưa gắn tài liệu nào",
              description: "File và thư mục trong Kho tài liệu có thể gắn vào hợp đồng để tra cứu tại đây.",
            }}
          />
        )}
      </div>

      {file.preview && (
        <PreviewModal open onClose={file.closePreview} url={file.preview.url} fileName={file.preview.name} />
      )}
      {attaching && (
        <AttachDriveItemsDialog
          contractId={contractId}
          linkedIds={new Set(rows.map((r) => r.id))}
          onClose={() => setAttaching(false)}
        />
      )}
      {unlinking && (
        <ConfirmModal
          open
          onOpenChange={(open) => !open && setUnlinking(null)}
          title={`Gỡ “${unlinking.name}”?`}
          description="Tài liệu không còn hiện trong hợp đồng này nhưng vẫn nằm trong Kho tài liệu."
          confirmLabel="Gỡ"
          variant="danger"
          loading={unlinkMutation.isPending}
          onConfirm={() => unlinkMutation.mutate(unlinking)}
        />
      )}
    </div>
  );
}
