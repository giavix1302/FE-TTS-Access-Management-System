import { Fragment, type ReactNode } from "react";
import { useParams } from "react-router-dom";

/**
 * Trang chi tiết mount lại khi `:id` đổi. Đi thẳng từ bản ghi này sang bản ghi khác (popup chuông) thì React Router
 * giữ nguyên component → tab, form, dialog của bản ghi cũ còn sót lại.
 */
export function RemountOnId({ children }: { children: ReactNode }) {
  const { id } = useParams();
  return <Fragment key={id}>{children}</Fragment>;
}
