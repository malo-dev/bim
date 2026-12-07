
import { createApi } from "@reduxjs/toolkit/query/react";
import axiosInstance from "./axiosInstance";


const axiosBaseQuery = () => async ({ url, method, data, params, headers }) => {
  try {
    const result = await axiosInstance({ url, method, data, params, headers });
    return { data: result.data };
  } catch (err) {
    return {
      error: {
        status: err.response?.status,
        data: err.response?.data || err.message,
      },
    };
  }
};

export const userApi = createApi({
  reducerPath: "userApi",
  baseQuery: axiosBaseQuery(),
  tagTypes: ["User"],

  endpoints: (builder) => ({
   
    getAllUsers: builder.query({
      query: (params = {}) => ({
        url: "/auth/users",
        method: "GET",
        params: {
          ...params,
          paginate: params.paginate !== undefined ? params.paginate.toString() : "true",
        },
      }),
      providesTags: (result) =>
        result?.data
          ? [
              ...result.data.map((user) => ({ type: "User", id: user.id })),
              { type: "User", id: "LIST" },
            ]
          : [{ type: "User", id: "LIST" }],
    }),

 
    // Recherche d'un destinataire : le serveur ne renvoie que id, nom et n° de compte.
    searchMembers: builder.query({
      query: (q) => ({ url: "/auth/members/search", method: "GET", params: { q } }),
      keepUnusedDataFor: 30,
    }),

    getUserById: builder.query({
      query: (id) => ({
        url: `/auth/users/${id}`,
        method: "GET",
      }),
      providesTags: (result, error, id) => [{ type: "User", id }],
    }),


    updateUser: builder.mutation({
      query: ({ id, formData }) => ({
        url: `/auth/users/${id}/profile`,
        method: "PUT",
        data: formData,
        headers: { "Content-Type": "multipart/form-data" },
      }),
      invalidatesTags: (result, error, { id }) => [{ type: "User", id }, { type: "User", id: "LIST" }],
    }),

    deleteAccount: builder.mutation({
      // Compte avec mot de passe : { password } ; compte créé sans mot de passe : { confirm: true }.
      query: ({ password, confirm }) => ({
        url: "/auth/account",
        method: "DELETE",
        data: password ? { password } : { confirm: !!confirm },
      }),
      invalidatesTags: [{ type: "User", id: "LIST" }],
    }),

    // ── Espace Gestion (staff BIM uniquement — protégé côté serveur) ──
    toggleUserBlock: builder.mutation({
      query: (id) => ({ url: `/auth/users/${id}/block-user`, method: "PUT" }),
      invalidatesTags: (result, error, id) => [{ type: "User", id }, { type: "User", id: "LIST" }],
    }),

    toggleUserActive: builder.mutation({
      query: (id) => ({ url: `/auth/users/${id}/activate`, method: "PUT" }),
      invalidatesTags: (result, error, id) => [{ type: "User", id }, { type: "User", id: "LIST" }],
    }),

    adminRechargeUser: builder.mutation({
      query: ({ id, amount }) => ({ url: `/auth/users/${id}/admin-recharge`, method: "POST", data: { amount } }),
      invalidatesTags: (result, error, { id }) => [{ type: "User", id }, { type: "User", id: "LIST" }],
    }),

    adminResetUserPassword: builder.mutation({
      query: (id) => ({ url: `/auth/users/${id}/admin-reset-password`, method: "POST" }),
      invalidatesTags: (result, error, id) => [{ type: "User", id }],
    }),

    adminDeleteUser: builder.mutation({
      query: (id) => ({ url: `/auth/users/${id}`, method: "DELETE" }),
      invalidatesTags: [{ type: "User", id: "LIST" }],
    }),
  }),
});


export const {
  useGetAllUsersQuery,
  useGetUserByIdQuery,
  useSearchMembersQuery,
  useUpdateUserMutation,
  useDeleteAccountMutation,
  useToggleUserBlockMutation,
  useToggleUserActiveMutation,
  useAdminRechargeUserMutation,
  useAdminResetUserPasswordMutation,
  useAdminDeleteUserMutation,
} = userApi;
