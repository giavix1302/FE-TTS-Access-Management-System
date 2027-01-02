import axiosInstance from "@/api/axios";
import type {
  CustomerListItem,
  CustomerDetail,
  CustomerContractItem,
  CustomerContact,
  CustomerContractStatus,
  CustomerGender,
  CustomerType,
  Contact,
  ContactDetail,
  ContactListItem,
  ShortNameSuggestion,
} from "@/types/customer.types";

interface ApiResponse<T> {
  success: boolean;
  data: T;
}

interface PagedApiResponse<T> {
  success: boolean;
  data: T[];
  meta: {
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
  };
}

export interface CreateCustomerResult {
  id: string;
  customerType: CustomerType;
  displayName: string;
  phone: string;
  email?: string;
  isActive: boolean;
  createdAt: string;
}

export interface GetCustomersParams {
  search?: string;
  customer_type?: CustomerType;
  is_active?: boolean;
  page?: number;
  page_size?: number;
}

export interface CreateIndividualCustomerBody {
  isPartner?: boolean;
  fullName: string;
  phone: string;
  nationalId: string;
  email?: string;
  nationalIdIssueDate?: string;
  nationalIdIssuePlace?: string;
  dateOfBirth?: string;
  gender?: CustomerGender;
  nationality?: string;
  hometown?: string;
  permanentAddress?: string;
}

export interface CreateBusinessCustomerBody {
  isPartner?: boolean;
  internationalName: string;
  shortName: string;
  taxCode: string;
  taxAddress?: string;
  officeAddress?: string;
  representative?: string;
  representativeTitle?: string;
  phone?: string;
  email?: string;
}

export interface UpdateIndividualCustomerBody {
  /** Bỏ đánh dấu khi còn xe / hóa đơn đối tác → 409 CUSTOMER_PARTNER_IN_USE */
  isPartner?: boolean;
  fullName?: string;
  phone?: string;
  email?: string;
  nationalId?: string;
  nationalIdIssueDate?: string;
  nationalIdIssuePlace?: string;
  dateOfBirth?: string;
  // "" = xóa giới tính (PUT sửa từng phần)
  gender?: CustomerGender | "";
  nationality?: string;
  hometown?: string;
  permanentAddress?: string;
}

export interface UpdateBusinessCustomerBody {
  /** Bỏ đánh dấu khi còn xe / hóa đơn đối tác → 409 CUSTOMER_PARTNER_IN_USE */
  isPartner?: boolean;
  internationalName?: string;
  shortName?: string;
  taxCode?: string;
  taxAddress?: string;
  officeAddress?: string;
  representative?: string;
  representativeTitle?: string;
  phone?: string;
  email?: string;
}

export interface GetCustomerContractsParams {
  status?: CustomerContractStatus;
  page?: number;
  page_size?: number;
}

export interface ContactInput {
  fullName: string;
  phone?: string | null;
  email?: string | null;
}

export interface CustomerContactInput extends ContactInput {
  title?: string | null;
  isPrimary?: boolean;
}

export type UpdateCustomerContactBody = Partial<ContactInput> & {
  title?: string | null;
  isPrimary?: boolean;
};

export interface LinkCustomerContactBody {
  contactId: string;
  title?: string | null;
  isPrimary?: boolean;
}

export interface GetContactsParams {
  search?: string;
  page?: number;
  page_size?: number;
}

export const getCustomers = (params?: GetCustomersParams) =>
  axiosInstance
    .get<PagedApiResponse<CustomerListItem>>("/customers", { params })
    .then((r) => r.data);

export const getCustomerById = (id: string) =>
  axiosInstance
    .get<ApiResponse<CustomerDetail>>(`/customers/${id}`)
    .then((r) => r.data);

export const createIndividualCustomer = (body: CreateIndividualCustomerBody) =>
  axiosInstance
    .post<ApiResponse<CreateCustomerResult>>("/customers/individual", body)
    .then((r) => r.data);

export const createBusinessCustomer = (body: CreateBusinessCustomerBody) =>
  axiosInstance
    .post<ApiResponse<CreateCustomerResult>>("/customers/business", {
      ...body,
      shortName: body.shortName.trim().toUpperCase(),
    })
    .then((r) => r.data);

// Tốn 1 lượt AI (10 lần/phút, chung các API AI) — chỉ gọi khi bấm nút. Nới timeout vì BE chờ AI lâu hơn 30s mặc định
export const suggestBusinessShortName = (companyName: string, signal?: AbortSignal) =>
  axiosInstance
    .post<ApiResponse<ShortNameSuggestion>>(
      "/customers/business/short-name-suggestion",
      { companyName },
      { timeout: 90000, signal },
    )
    .then((r) => r.data);

export const updateIndividualCustomer = (id: string, body: UpdateIndividualCustomerBody) =>
  axiosInstance
    .put<ApiResponse<CustomerDetail>>(`/customers/${id}/individual`, body)
    .then((r) => r.data);

export const updateBusinessCustomer = (id: string, body: UpdateBusinessCustomerBody) =>
  axiosInstance
    .put<ApiResponse<CustomerDetail>>(`/customers/${id}/business`, {
      ...body,
      ...(body.shortName !== undefined
        ? { shortName: body.shortName.trim().toUpperCase() }
        : {}),
    })
    .then((r) => r.data);

export const activateCustomer = (id: string) =>
  axiosInstance
    .put<void>(`/customers/${id}/activate`)
    .then(() => undefined);

export const deactivateCustomer = (id: string) =>
  axiosInstance
    .put<void>(`/customers/${id}/deactivate`)
    .then(() => undefined);

export const getCustomerContracts = (id: string, params?: GetCustomerContractsParams) =>
  axiosInstance
    .get<PagedApiResponse<CustomerContractItem>>(`/customers/${id}/contracts`, { params })
    .then((r) => r.data);

export const getCustomerContacts = (id: string) =>
  axiosInstance
    .get<ApiResponse<CustomerContact[]>>(`/customers/${id}/contacts`)
    .then((r) => r.data);

export const createCustomerContact = (id: string, body: CustomerContactInput) =>
  axiosInstance
    .post<ApiResponse<CustomerContact>>(`/customers/${id}/contacts`, body)
    .then((r) => r.data);

export const linkCustomerContact = (id: string, body: LinkCustomerContactBody) =>
  axiosInstance
    .post<ApiResponse<CustomerContact>>(`/customers/${id}/contacts/link`, body)
    .then((r) => r.data);

export const updateCustomerContact = (
  id: string,
  contactId: string,
  body: UpdateCustomerContactBody,
) =>
  axiosInstance
    .put<ApiResponse<CustomerContact>>(`/customers/${id}/contacts/${contactId}`, body)
    .then((r) => r.data);

export const deleteCustomerContact = (id: string, contactId: string) =>
  axiosInstance
    .delete<void>(`/customers/${id}/contacts/${contactId}`)
    .then(() => undefined);

export const getContacts = (params?: GetContactsParams) =>
  axiosInstance
    .get<PagedApiResponse<ContactListItem>>("/contacts", { params })
    .then((r) => r.data);

export const getContactById = (id: string) =>
  axiosInstance.get<ApiResponse<ContactDetail>>(`/contacts/${id}`).then((r) => r.data);

export const createContact = (body: ContactInput) =>
  axiosInstance.post<ApiResponse<Contact>>("/contacts", body).then((r) => r.data);

export const updateContact = (id: string, body: Partial<ContactInput>) =>
  axiosInstance.put<ApiResponse<Contact>>(`/contacts/${id}`, body).then((r) => r.data);

export const deactivateContact = (id: string) =>
  axiosInstance.delete<void>(`/contacts/${id}`).then(() => undefined);
