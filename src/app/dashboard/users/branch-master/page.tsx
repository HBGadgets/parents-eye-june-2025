"use client";

import React, {
  useCallback,
  useEffect,
  useState,
  useRef,
  useMemo,
} from "react";
import axios from "axios";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { CustomTable, CellContent } from "@/components/ui/CustomTable";
import SearchComponent from "@/components/ui/SearchOnlydata";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Combobox } from "@/components/ui/combobox";
import DateRangeFilter from "@/components/ui/DateRangeFilter";
import {
  getCoreRowModel,
  useReactTable,
  VisibilityState,
  type ColumnDef,
} from "@tanstack/react-table";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/services/apiService";
import { useSchoolData } from "@/hooks/useSchoolData";
import { Branch as branch } from "@/interface/modal";
import { useExport } from "@/hooks/useExport";
import { formatDate } from "@/util/formatDate";
import { Alert } from "@/components/Alert";
import ResponseLoader from "@/components/ResponseLoader";
import { CustomFilter } from "@/components/ui/CustomFilter";
import { ColumnVisibilitySelector } from "@/components/column-visibility-selector";
import { ExpirationDatePicker } from "@/components/ui/ExpirationDatePicker";
import Cookies from "js-cookie";
import { toast } from "sonner";
import { BranchNotificationCell } from "@/components/branch-master/BranchNotificationCell";
import authAxios from "@/lib/authAxios";
import { ModuleAccessModal } from "@/components/access/ModuleAccessModal";
import { ShareCredentialsButton } from "@/components/access/ShareCredentialsButton";
import { PasswordCell } from "@/components/access/PasswordCell";

type branchAccess = {
  _id: string;
  branchName: string;
  fullAccess: boolean;
};
interface SchoolMinimal {
  _id: string;
  schoolName: string;
}

// Interface for decoded token
interface DecodedToken {
  userId: string;
  role: string;
  schoolId?: string;
  branchId?: string;
  id?: string;
  schoolName?: string;
  AssignedBranch?: Array<{ _id: string; username: string }>;
  [key: string]: any;
}

// Helper function to decode JWT token
const getDecodedToken = (token: string): DecodedToken | null => {
  try {
    const base64Url = token.split(".")[1];
    const base64 = base64Url.replace(/-/g, "+").replace(/_/g, "/");
    const jsonPayload = decodeURIComponent(
      atob(base64)
        .split("")
        .map((c) => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2))
        .join("")
    );
    return JSON.parse(jsonPayload);
  } catch (error) {
    console.error("Error decoding token:", error);
    return null;
  }
};

// Helper function to get token from storage
const getAuthToken = (): string | null => {
  if (typeof window !== "undefined") {
    return Cookies.get("token") || null;
  }
  return null;
};

// Custom Branch Edit Dialog Component
const BranchEditDialog = ({
  data,
  isOpen,
  onClose,
  onSave,
  schoolOptions,
  isVerified,
  onVerificationRequired,
  isSuperAdmin,
  isSchoolRole,
  updatebranchMutation,
}: {
  data: any;
  isOpen: boolean;
  onClose: () => void;
  onSave: (data: any) => void;
  schoolOptions: { label: string; value: string }[];
  isVerified: boolean;
  onVerificationRequired: (field: string) => void;
  isSuperAdmin: boolean;
  isSchoolRole: boolean;
  updatebranchMutation: any;
}) => {
  const [formData, setFormData] = useState(data);
  const [expirationDate, setExpirationDate] = useState<Date | null>(
    data.subscriptionExpirationDate
      ? new Date(data.subscriptionExpirationDate)
      : null
  );

  useEffect(() => {
    setFormData(data);
    setExpirationDate(
      data.subscriptionExpirationDate
        ? new Date(data.subscriptionExpirationDate)
        : null
    );
  }, [data]);

  const handleSave = () => {
    const updatedData = {
      ...formData,
      subscriptionExpirationDate: expirationDate
        ? expirationDate.toISOString().split("T")[0]
        : null,
    };
    onSave(updatedData);
  };

  const handleFieldChange = (key: string, value: any) => {
    setFormData((prev: any) => ({ ...prev, [key]: value }));
  };

  const handleDateFocus = () => {
    if (!isVerified) {
      onVerificationRequired("subscriptionExpirationDate");
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-[600px]">
        <DialogHeader>
          <DialogTitle>Edit Branch</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Branch Name */}
            <div className="grid gap-2">
              <Label htmlFor="edit-branchName">Branch Name *</Label>
              <Input
                id="edit-branchName"
                value={formData.branchName || ""}
                onChange={(e) =>
                  handleFieldChange("branchName", e.target.value)
                }
                required
              />
            </div>

            {/* School Name (for superadmin only) */}
            {isSuperAdmin && (
              <div className="grid gap-2">
                <Label htmlFor="edit-schoolId">School *</Label>
                <Combobox
                  items={schoolOptions}
                  value={formData.schoolId}
                  onValueChange={(value) =>
                    handleFieldChange("schoolId", value)
                  }
                  placeholder="Select school..."
                  width="w-full"
                />
              </div>
            )}

            {/* Mobile Number */}
            <div className="grid gap-2">
              <Label htmlFor="edit-mobileNo">Mobile Number *</Label>
              <Input
                id="edit-mobileNo"
                value={formData.mobileNo || ""}
                onChange={(e) => handleFieldChange("mobileNo", e.target.value)}
                required
              />
            </div>

            {/* Email */}
            <div className="grid gap-2">
              <Label htmlFor="edit-email">Email *</Label>
              <Input
                id="edit-email"
                type="email"
                value={formData.email || ""}
                onChange={(e) => handleFieldChange("email", e.target.value)}
                required
              />
            </div>

            {/* Username */}
            <div className="grid gap-2">
              <Label htmlFor="edit-username">Username *</Label>
              <Input
                id="edit-username"
                value={formData.username || ""}
                onChange={(e) => handleFieldChange("username", e.target.value)}
                required
              />
            </div>

            {/* Password */}
            <div className="grid gap-2">
              <Label htmlFor="edit-password">Password *</Label>
              <Input
                id="edit-password"
                value={formData.password || ""}
                onChange={(e) => handleFieldChange("password", e.target.value)}
                required
              />
            </div>

            {/* Expiration Date */}
            {(isSuperAdmin || isSchoolRole) && (
              // <div className="grid gap-2">
              //   <Label htmlFor="edit-expirationDate">Expiration Date</Label>
              //   <DatePicker
              //     setDate={expirationDate}
              //     onChange={setExpirationDate}
              //     onFocus={handleDateFocus}
              //     placeholderText="Select expiration date"
              //     className="w-full"
              //     disabled={!isVerified}
              //   />
              // </div>
              <ExpirationDatePicker
                date={expirationDate}
                onDateChange={(date) => {
                  if (date) {
                    setExpirationDate(date);
                  }
                }}
                placeholder="Select expiration date"
                minDate={new Date()}
              // disabled={!isVerified}
              />
            )}

            {/* Full Access Checkbox */}
            {(isSuperAdmin || isSchoolRole) && (
              <div className="flex items-center gap-3 mt-2">
                <input
                  type="checkbox"
                  id="edit-fullAccess"
                  checked={formData.fullAccess || false}
                  onChange={(e) =>
                    handleFieldChange("fullAccess", e.target.checked)
                  }
                  className="h-5 w-5"
                />
                <Label htmlFor="edit-fullAccess">Full Access</Label>
              </div>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            onClick={handleSave}
            disabled={updatebranchMutation.isPending}
          >
            {updatebranchMutation.isPending ? "Saving..." : "Save Changes"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default function BranchMaster() {
  const queryClient = useQueryClient();
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const [filteredData, setFilteredData] = useState<branch[]>([]);
  const [filterResults, setFilterResults] = useState<branch[]>([]);
  const [accessTarget, setAccessTarget] = useState<branch | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<branch | null>(null);
  const [deactivateTarget, setDeactivateTarget] = useState<branch | null>(null);
  const [includeParents, setIncludeParents] = useState<boolean>(false);
  const [editTarget, setEditTarget] = useState<branch | null>(null);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [moduleAccessTarget, setModuleAccessTarget] = useState<branch | null>(null);
  const [moduleAccessOpen, setModuleAccessOpen] = useState(false);
  const [columnVisibility, setColumnVisibility] =
    React.useState<VisibilityState>({});
  const { exportToPDF, exportToExcel } = useExport();
  const { data: schoolData } = useSchoolData();
  const [school, setSchool] = useState<string>("");
  const [schoolSearch, setSchoolSearch] = useState("");
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [isVerificationDialogOpen, setIsVerificationDialogOpen] =
    useState(false);
  const [isVerified, setIsVerified] = useState(false);
  const [currentProtectedField, setCurrentProtectedField] = useState<
    string | null
  >(null);

  // FIXED: Combine all user info into a single state to avoid synchronization issues
  const [userInfo, setUserInfo] = useState<{
    role: string | null;
    userSchoolId: string | null;
    userBranchId: string | null;
    userSchoolName: string | null;
    assignedBranches: string[];
  }>({
    role: null,
    userSchoolId: null,
    userBranchId: null,
    userSchoolName: null,
    assignedBranches: [],
  });

  // Get user info from token - FIXED: Single useEffect to set all user info
  useEffect(() => {
    const token = getAuthToken();
    if (token) {
      const decoded = getDecodedToken(token);
      // console.log("[Branch Master - Decoded Token]: ", decoded);

      const role = (decoded?.role || "").toLowerCase();

      // Handle schoolId based on role
      let schoolIdToUse = null;

      if (role === "school" || role === "schooladmin") {
        schoolIdToUse = decoded?.id || null;
      } else if (
        role === "branchgroup" ||
        role === "branch" ||
        role === "branchadmin"
      ) {
        schoolIdToUse = decoded?.schoolId || null;
      } else {
        schoolIdToUse = decoded?.schoolId || null;
      }

      // Handle branchId
      let branchIdToUse = null;
      if (role === "branch" || role === "branchadmin") {
        branchIdToUse = decoded?.id || null;
      } else {
        branchIdToUse = decoded?.branchId || null;
      }

      // Handle assigned branches for branchGroup role
      let assignedBranchIds: string[] = [];
      if (role === "branchgroup" && decoded?.AssignedBranch) {
        assignedBranchIds = decoded.AssignedBranch.map(
          (branch: any) => branch?._id
        );
        // console.log("[BranchGroup Role] Assigned Branches extracted:", {
        //   assignedBranchIds,
        //   rawAssignedBranches: decoded.AssignedBranch,
        // });
      }

      // FIXED: Set all user info in one state update
      setUserInfo({
        role,
        userSchoolId: schoolIdToUse,
        userBranchId: branchIdToUse,
        userSchoolName: decoded?.schoolName || null,
        assignedBranches: assignedBranchIds,
      });

      // console.log("[Branch Master - Final User Info SET]:", {
      //   role,
      //   userSchoolId: schoolIdToUse,
      //   userBranchId: branchIdToUse,
      //   userSchoolName: decoded?.schoolName,
      //   assignedBranches: assignedBranchIds,
      //   assignedBranchesCount: assignedBranchIds.length,
      // });
    }
  }, []);

  // Destructure userInfo for easier access
  const { role, userSchoolId, userBranchId, userSchoolName, assignedBranches } =
    userInfo;

  const normalizedRole = useMemo(() => {
    const r = (role || "").toLowerCase();
    if (["superadmin", "super_admin", "admin", "root"].includes(r))
      return "superAdmin";
    if (["school", "schooladmin"].includes(r)) return "school";
    if (["branch", "branchadmin"].includes(r)) return "branch";
    if (["branchgroup"].includes(r)) return "branchGroup";
    return undefined;
  }, [role]);

  const isSuperAdmin = normalizedRole === "superAdmin";
  const isSchoolRole = normalizedRole === "school";
  const isBranchRole = normalizedRole === "branch";
  const isBranchGroup = normalizedRole === "branchGroup";

  // FIXED: Fetch branch data with proper dependency tracking
  const {
    data: branches,
    isLoading,
    isError,
    error,
  } = useQuery<branch[]>({
    queryKey: ["branches", userSchoolId, normalizedRole, assignedBranches],
    queryFn: async () => {
      // console.log("[Branch Master - QueryFn Executing]:", {
      //   isBranchGroup,
      //   assignedBranches,
      //   assignedBranchesCount: assignedBranches?.length || 0,
      //   userSchoolId,
      //   normalizedRole,
      // });

      // For branchGroup
      if (isBranchGroup) {
        // console.log("[Branch Master - BranchGroup: Fetching ALL branches]:", {
        //   assignedBranches,
        //   assignedBranchesCount: assignedBranches.length,
        // });
        try {
          const res = await api.get<branch[]>("/branch");
          // console.log("[Branch Master - BranchGroup API Response]:", {
          //   url: "/branch",
          //   totalBranches: res?.length,
          //   assignedBranches,
          //   responseBranches: res?.map((b) => ({
          //     id: b._id,
          //     name: b.branchName,
          //   })),
          // });
          return res || [];
        } catch (error) {
          // console.error("[Branch Master - BranchGroup API Error]:", error);
          return [];
        }
      }
      // For school and branch roles, use schoolId parameter
      else if (!isSuperAdmin && userSchoolId) {
        // console.log("[Branch Master - Fetching with schoolId param]:", {
        //   role: normalizedRole,
        //   userSchoolId,
        // });
        try {
          const res = await api.get<branch[]>(
            `/branch?schoolId=${userSchoolId}`
          );
          // console.log("[Branch Master - API Response]:", {
          //   url: `/branch?schoolId=${userSchoolId}`,
          //   response: res,
          //   responseLength: res?.length,
          // });
          return res || [];
        } catch (error) {
          // console.error("[Branch Master - API Error]:", error);
          return [];
        }
      }
      // For superadmin, get all branches
      else {
        const res = await api.get<branch[]>("/branch");
        return res || [];
      }
    },
    // FIXED: Simplified enabled condition
    enabled:
      !!normalizedRole &&
      (isBranchGroup
        ? assignedBranches.length > 0
        : !isSuperAdmin
          ? !!userSchoolId
          : true),
  });

  // FIXED: Filter branches based on user role
  const filteredBranches = useMemo(() => {
    if (!branches) {
      // console.log("[Branch Master - No branches data]");
      return [];
    }

    // console.log("[Branch Master - Filtering Branches]:", {
    //   totalBranches: branches.length,
    //   role: normalizedRole,
    //   userSchoolId,
    //   userBranchId,
    //   isBranchGroup,
    //   assignedBranches,
    //   assignedBranchesCount: assignedBranches.length,
    //   branches: branches.map((b) => ({
    //     id: b._id,
    //     name: b.branchName,
    //     schoolId: typeof b.schoolId === "object" ? b.schoolId._id : b.schoolId,
    //   })),
    // });

    if (isSchoolRole && userSchoolId) {
      const filtered = branches.filter((branch) => {
        const branchSchoolId =
          typeof branch.schoolId === "object"
            ? branch?.schoolId?._id
            : branch?.schoolId;
        return branchSchoolId === userSchoolId;
      });
      // console.log("[School Role Filtered]:", filtered.length);
      return filtered;
    } else if (isBranchRole && userBranchId) {
      const filtered = branches.filter((branch) => branch?._id === userBranchId);
      // console.log("[Branch Role Filtered]:", filtered.length);
      return filtered;
    } else if (isBranchGroup && assignedBranches.length > 0) {
      // FIXED: Filter branches that match assigned branch IDs
      const filtered = branches.filter((branch) => {
        const isInAssignedBranches = assignedBranches.includes(branch?._id);

        if (isInAssignedBranches) {
          // console.log("[BranchGroup - Including Branch]:", {
          //   branchId: branch._id,
          //   branchName: branch.branchName,
          // });
        }

        return isInAssignedBranches;
      });

      // console.log("[BranchGroup Role Filtered - FINAL]:", {
      //   filteredCount: filtered.length,
      //   assignedBranchesCount: assignedBranches.length,
      //   assignedBranches,
      //   filteredBranches: filtered.map((f) => ({
      //     id: f._id,
      //     name: f.branchName,
      //   })),
      // });
      return filtered;
    }

    // For superadmin, return all branches
    // console.log("[SuperAdmin - Returning all branches]:", branches.length);
    return branches;
  }, [
    branches,
    isSchoolRole,
    isBranchRole,
    isBranchGroup,
    userSchoolId,
    userBranchId,
    isSuperAdmin,
    normalizedRole,
    assignedBranches,
  ]);

  // School data - Convert to Combobox format with role-based filtering
  const schoolOptions = useMemo(() => {
    if (!schoolData) return [];

    let filteredSchools = schoolData;

    // Filter schools based on role
    if ((isSchoolRole || isBranchGroup) && userSchoolId) {
      filteredSchools = schoolData.filter((s) => s?._id === userSchoolId);
    } else if (isBranchRole && userSchoolId) {
      filteredSchools = schoolData.filter((s) => s?._id === userSchoolId);
    }

    return filteredSchools
      .filter((s) => s?._id && s?.schoolName)
      .map((s) => ({
        label: s?.schoolName,
        value: s?._id,
      }));
  }, [schoolData, isSchoolRole, isBranchRole, isBranchGroup, userSchoolId]);

  // Set default school for school, branch, and branch group roles
  useEffect(() => {
    if (
      (isSchoolRole || isBranchRole || isBranchGroup) &&
      userSchoolId &&
      !school
    ) {
      setSchool(userSchoolId);
      // console.log("[Branch Master - Setting Default School]:", {
      //   role: normalizedRole,
      //   userSchoolId,
      //   isBranchGroup,
      // });
    }
  }, [
    isSchoolRole,
    isBranchRole,
    isBranchGroup,
    userSchoolId,
    school,
    normalizedRole,
  ]);

  useEffect(() => {
    if (filteredBranches && filteredBranches.length > 0) {
      setFilteredData(filteredBranches);
      setFilterResults(filteredBranches);
    } else {
      setFilteredData([]);
      setFilterResults([]);
    }
  }, [filteredBranches]);


  // Columns for export
  const columnsForExport = [
    { key: "branchName", header: "Branch Name" },
    ...(isSuperAdmin
      ? [{ key: "schoolId.schoolName", header: "School Name" }]
      : []),
    { key: "mobileNo", header: "Mobile" },
    { key: "email", header: "Email" },
    { key: "username", header: "Username" },
    { key: "password", header: "Password" },
    { key: "subscriptionExpirationDate", header: "Expiration Date" },
    { key: "createdAt", header: "Registration Date" },
    ...(isSuperAdmin || isSchoolRole || isBranchGroup
      ? [
        {
          key: "fullAccess",
          header: "Access Level",
          formatter: (val: unknown) =>
            (val as boolean) ? "Full Access" : "Limited Access",
        },
      ]
      : []),
  ];

  const handleExportPDF = () => {
    const dataToExport = filteredData.length > 0 ? filteredData : branches || [];
    exportToPDF(dataToExport, columnsForExport, {
      title: "Branch Master Report",
      filename: "branch_master_report",
    });
  };

  const handleExportExcel = () => {
    const dataToExport = filteredData.length > 0 ? filteredData : branches || [];
    exportToExcel(dataToExport, columnsForExport, {
      title: "Branch Master Report",
      filename: "branch_master_report",
    });
  };

  // Mutation to add a new branch
  const addbranchMutation = useMutation({
    mutationFn: async (newbranch: any) => {
      const response = await api.post("branch", newbranch) as { branch: branch };
      return response.branch;
    },
    onSuccess: () => {
      // Simply invalidate the queries to refetch fresh data
      queryClient.invalidateQueries({ queryKey: ["branches"] });

      // Close dialog and reset form
      closeButtonRef.current?.click();

      // Reset form states
      if (isSuperAdmin) {
        setSchool("");
        setSchoolSearch("");
      }
      setSelectedDate(null);

      // alert("Branch added successfully.");
      toast.success("Branch added successfully.");
    },
    onError: (err: any) => {
      alert(
        `Failed to add branch: ${err.response?.data?.message || err.message}`
      );
    },
  });

  // Mutation for Access control
  const accessMutation = useMutation({
    mutationFn: async (branch: { _id: string; fullAccess: boolean }) => {
      console.log("Acccess Mutation Fn:", branch);
      return await api.put(`branch/accessgrant/${branch._id}`, {
        fullAccess: branch.fullAccess,
      });
    },
    onSuccess: async () => {
      // Wait for invalidation and refetch to complete
      await queryClient.invalidateQueries({
        queryKey: ["branches"],
        refetchType: "active",
      });

      setAccessTarget(null);
      // alert("Access updated successfully.");
      toast.success("Access updated successfully.");
    },
    onError: (err: any) => {
      alert(
        `Failed to update access: ${err.response?.data?.message || err.message}`
      );
    },
  });

  const updatebranchMutation = useMutation({
    mutationFn: async ({
      branchId,
      data,
    }: {
      branchId: string;
      data: Partial<branch>;
    }) => {
      return await api.put(`branch/${branchId}`, data);
    },
    onSuccess: () => {
      // Invalidate queries to refetch fresh data
      queryClient.invalidateQueries({ queryKey: ["branches"] });

      // Close dialog and reset states
      setEditDialogOpen(false);
      setEditTarget(null);
      setIsVerified(false);

      // alert("Branch updated successfully.");
      toast.success("Branch updated successfully.");
    },
    onError: (err: any) => {
      alert(
        `Failed to update branch: ${err.response?.data?.message || err.message}`
      );
    },
  });

  // Mutation to delete a branch

  const deletebranchMutation = useMutation({
    mutationFn: async (branchId: string) => {
      return await api.delete(`branch/${branchId}`);
    },
    onSuccess: () => {
      // Invalidate queries to refetch fresh data
      queryClient.invalidateQueries({ queryKey: ["branches"] });

      // Reset delete target
      setDeleteTarget(null);

      // alert("Branch deleted successfully.");
      toast.error("Branch deleted successfully.");
    },
    onError: (err: any) => {
      alert(
        `Failed to delete branch: ${err.response?.data?.message || err.message}`
      );
    },
  });

  const deactivateMutation = useMutation({
    mutationFn: async ({
      branch,
      includeParents,
    }: {
      branch: branch;
      includeParents: boolean;
    }) => {
      const token = Cookies.get("token");
      const nextActiveState = !branch.Active;
      const payload: Record<string, any> = {
        userRole: branch.role || "branch",
      };

      if (includeParents) {
        payload.branchAndParentsActive = nextActiveState;
      } else {
        payload.Active = nextActiveState;
      }

      return await authAxios.put(
        `/user/deactivate/${branch._id}`,
        payload,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["branches"] });
      const actionText = variables.branch.Active ? "deactivated" : "activated";
      const targetText = variables.includeParents
        ? "Branch and parents"
        : "Branch";
      toast.success(`${targetText} ${actionText} successfully.`);
      setDeactivateTarget(null);
      setIncludeParents(false);
    },
    onError: (err: any) => {
      toast.error(
        `Failed to update branch status: ${
          err.response?.data?.message || err.message
        }`
      );
    },
  });

  // Handle search
  const handleSearchResults = useCallback((results: branch[]) => {
    setFilteredData(results);
  }, []);

  // Handle save action for edit branch
  const handleSave = (updatedData: Partial<branch>) => {
    if (!editTarget) return;

    const changedFields: Partial<Record<keyof branch, unknown>> = {};
    const flatEditTarget = {
      ...editTarget,
      schoolId: typeof editTarget.schoolId === "object" && editTarget.schoolId !== null
        ? (editTarget.schoolId as any)._id
        : editTarget.schoolId,
    };


    for (const key in updatedData) {
      const newValue = updatedData[key as keyof branch];
      const oldValue = flatEditTarget[key as keyof branch];

      if (newValue !== undefined && newValue !== oldValue) {
        changedFields[key as keyof branch] = newValue;
      }
    }

    if (Object.keys(changedFields).length === 0) {
      // console.log("No changes detected.");
      return;
    }

    updatebranchMutation.mutate({
      branchId: editTarget._id,
      data: changedFields,
    });
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;

    // Role-based school selection
    let selectedSchool = school;
    if (isSchoolRole || isBranchRole || isBranchGroup) {
      selectedSchool = userSchoolId;
    }

    // Validate school selection
    if (!selectedSchool) {
      if (isSuperAdmin) {
        alert("Please select a school");
      } else {
        alert(
          `School information not found for ${normalizedRole} role. Please contact administrator.`
        );
      }
      return;
    }

    const formattedDate = selectedDate
      ? selectedDate.toLocaleDateString("en-CA")
      : null;

    const data = {
      branchName: form.branchName.value,
      schoolId: selectedSchool,
      mobileNo: form.branchMobile.value,
      username: form.username.value,
      password: form.password.value,
      email: form.email.value,
      subscriptionExpirationDate: formattedDate,
      fullAccess:
        isSuperAdmin || isSchoolRole || isBranchGroup
          ? form.fullAccess?.checked
          : false,
    };

    try {
      await addbranchMutation.mutateAsync(data);
      form.reset(); // Reset the form after successful submission
    } catch (err: any) {
      // Error is already handled in mutation's onError
      // console.error("Error adding branch:", err);
    }
  };

  const handleDateFilter = useCallback(
    (start: Date | null, end: Date | null) => {
      if (!filteredBranches || (!start && !end)) {
        setFilteredData(filteredBranches || []);
        return;
      }

      const filtered = filteredBranches.filter((branch) => {
        if (!branch.createdAt) return false;

        const createdDate = new Date(branch.createdAt);
        return (!start || createdDate >= start) && (!end || createdDate <= end);
      });

      setFilteredData(filtered);
    },
    [filteredBranches]
  );

  const handleCustomFilter = useCallback((filtered: branch[]) => {
    setFilteredData(filtered);
  }, []);

  const columns = useMemo<ColumnDef<branch, CellContent>[]>(
    () => [
      {
        header: "Branch Name",
        accessorFn: (row) => ({
          type: "text",
          value: row.branchName ?? "",
        }),
        meta: { flex: 1, minWidth: 200, maxWidth: 320 },
        enableHiding: true,
      },

      ...(isSuperAdmin
        ? [
          {
            header: "School Name",
            accessorFn: (row) => ({
              type: "text",
              value: row.schoolId?.schoolName ?? "",
            }),
            meta: { flex: 1, minWidth: 200, maxWidth: 300 },
            enableHiding: true,
          },
        ]
        : []),

      {
        header: "Mobile",
        accessorFn: (row) => ({
          type: "text",
          value: row.mobileNo ?? "",
        }),
        meta: { flex: 1, minWidth: 150, maxWidth: 300 },
        enableHiding: true,
      },

      {
        header: "Username",
        accessorFn: (row) => ({
          type: "text",
          value: row.username ?? "",
        }),
        meta: { flex: 1, minWidth: 150, maxWidth: 300 },
        enableHiding: true,
      },

      {
        header: "Password",
        accessorFn: (row) => ({
          type: "custom",
          render: () => (
            <div className="flex items-center justify-center gap-1">
              <PasswordCell password={row.password} />
              <ShareCredentialsButton
                row={{ username: row.username, password: row.password }}
              />
            </div>
          ),
        }),
        meta: { flex: 1, minWidth: 150, maxWidth: 300 },
        enableHiding: true,
      },

      {
        header: "Registration Date",
        accessorFn: (row) => ({
          type: "text",
          value: formatDate(row.createdAt) ?? "",
        }),
        meta: { flex: 1, minWidth: 150, maxWidth: 300 },
        enableHiding: true,
      },

      {
        header: "Expiration Date",
        accessorFn: (row) => ({
          type: "text",
          value: row.subscriptionExpirationDate
            ? formatDate(row.subscriptionExpirationDate)
            : "---",
        }),
        meta: { flex: 1, minWidth: 150, maxWidth: 300 },
        enableHiding: true,
      },

      ...(isSuperAdmin || isSchoolRole
        ? [
          {
            header: "Access",
            accessorFn: (row: branch) => ({
              type: "group",
              items: [
                {
                  type: "button",
                  label: "Permissions",
                  onClick: () => {
                    setModuleAccessTarget(row);
                    setModuleAccessOpen(true);
                  },
                  className:
                    "w-32 text-center text-xs bg-yellow-400 hover:bg-yellow-500 font-semibold text-yellow-950 rounded-full px-3 py-1.5 cursor-pointer",
                },
              ],
            }),
            meta: { flex: 1, minWidth: 150, maxWidth: 180 },
            enableSorting: false,
            enableHiding: true,
          },
          {
            header: "Notifications",
            // ✅ Use cell for custom components
            accessorFn: (row) => (
              <BranchNotificationCell branchId={row._id} />
            ),
            meta: { flex: 1.5, minWidth: 230 },
            enableSorting: false,
            enableHiding: true,
          },
          {
            header: "Action",
            accessorFn: (row) => ({
              type: "group",
              items: [
                {
                  type: "button",
                  label: "Edit",
                  className:
                    "bg-yellow-400 hover:bg-yellow-500 text-[#733e0a] font-semibold cursor-pointer text-xs py-1.5 px-2.5 rounded-md whitespace-nowrap",
                  onClick: () => {
                    setEditTarget(row);
                    setEditDialogOpen(true);
                  },
                  disabled: accessMutation.isPending,
                },
                {
                  type: "button",
                  label: "Delete",
                  className:
                    "bg-yellow-400 hover:bg-yellow-500 text-red-600 font-semibold cursor-pointer xt-xs py-1.5 px-2.5 rounded-md whitespace-nowrap cursor-pointer",
                  onClick: () => setDeleteTarget(row),
                  disabled: deletebranchMutation.isPending,
                },
                {
                  type: "button",
                  label: row.Active ? "Deactivate" : "Activate",
                  className: `text-center text-xs font-semibold rounded-full py-1.5 px-3 whitespace-nowrap cursor-pointer ${row.Active
                    ? "bg-red-500 hover:bg-red-600 text-white"
                    : "bg-green-500 hover:bg-green-600 text-white"
                    }`,
                  onClick: () => {
                    setIncludeParents(false);
                    setDeactivateTarget(row);
                  },
                  disabled: deactivateMutation.isPending,
                },
              ],
            }),
            meta: {
              minWidth: 280,
              maxWidth: 320,
              width: 300,
            },
            enableSorting: false,
            enableHiding: true,
          },
        ]
        : []),
    ],
    [
      // Dependencies that affect column structure
      isSuperAdmin,
      accessMutation.isPending,
      deletebranchMutation.isPending,
      // Don't include state setters - they're stable
    ]
  );



  const table = useReactTable({
    data: filteredData,
    columns,
    state: { columnVisibility },
    onColumnVisibilityChange: setColumnVisibility,
    getCoreRowModel: getCoreRowModel(),
  });

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <ResponseLoader isLoading={isLoading} />

      <header className="flex items-center justify-between mb-3 shrink-0">
        <section className="flex space-x-4">
          <SearchComponent
            data={filterResults}
            displayKey={[
              "branchName",
              "mobileNo",
              "schoolId.schoolName",
              "username",
              "email",
            ]}
            placeholder="Search by branch, mobile, school..."
            onResults={handleSearchResults}
            className="w-[300px] mb-4"
          />
          <div>
            <DateRangeFilter
              onDateRangeChange={handleDateFilter}
              title="Search by Registration Date"
            />
          </div>
          {(isSuperAdmin || isSchoolRole || isBranchGroup) && (
            <CustomFilter
              data={filterResults as any[]}
              originalData={filterResults as any[]}
              filterFields={["fullAccess"]}
              onFilter={handleCustomFilter as any}
              placeholder={"Filter by Access"}
              className="w-[180px]"
              valueFormatter={(value) =>
                value ? "Full Access" : "Limited Access"
              }
              booleanToLable={"fullAccess"}
              trueValue={"Full Access"}
              falseValue={"Limited Access"}
            />
          )}
          <ColumnVisibilitySelector
            columns={table.getAllColumns()}
            buttonVariant="outline"
            buttonSize="default"
          />
        </section>

        <section className="flex flex-wrap gap-2 items-center mb-4">
          <Button variant="outline" onClick={handleExportPDF} className="gap-2">
            Export PDF
          </Button>
          <Button variant="outline" onClick={handleExportExcel} className="gap-2">
            Export Excel
          </Button>
          {(isSuperAdmin || isSchoolRole || isBranchGroup) && (
            <Dialog>
              <DialogTrigger asChild>
                <Button variant="default">Add branch</Button>
              </DialogTrigger>
              <DialogContent className="sm:max-w-[600px]">
                <form onSubmit={handleSubmit} className="space-y-4">
                  <DialogHeader>
                    <DialogTitle>Add branch</DialogTitle>
                  </DialogHeader>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="grid gap-2">
                      <Label htmlFor="branchName">Branch Name *</Label>
                      <Input
                        id="branchName"
                        name="branchName"
                        placeholder="Enter branch name"
                        required
                      />
                    </div>

                    {/* Show School field only for superadmin */}
                    {isSuperAdmin && (
                      <div className="grid gap-2">
                        <Label htmlFor="schoolId">School *</Label>
                        <Combobox
                          items={schoolOptions}
                          value={school}
                          onValueChange={setSchool}
                          placeholder="Search school..."
                          searchPlaceholder="Search schools..."
                          emptyMessage="No school found."
                          width="w-full"
                          onSearchChange={setSchoolSearch}
                          searchValue={schoolSearch}
                        />
                      </div>
                    )}

                    {/* Show school info for non-superadmin roles */}
                    {(isSchoolRole || isBranchGroup) && userSchoolName && (
                      <div className="grid gap-2">
                        <Label htmlFor="schoolInfo">School</Label>
                        <Input
                          id="schoolInfo"
                          value={userSchoolName}
                          disabled
                          className="bg-gray-100"
                          placeholder="Your assigned school"
                        />
                        <input
                          type="hidden"
                          name="schoolId"
                          value={userSchoolId || ""}
                        />
                        <p className="text-xs text-gray-500">
                          School is automatically assigned to your account
                        </p>
                      </div>
                    )}

                    <div className="grid gap-2">
                      <Label htmlFor="email">Email *</Label>
                      <Input
                        id="email"
                        name="email"
                        type="email"
                        placeholder="Enter email address"
                        required
                      />
                    </div>

                    <div className="grid gap-2">
                      <Label htmlFor="branchMobile">Mobile No *</Label>
                      <Input
                        id="branchMobile"
                        name="branchMobile"
                        type="tel"
                        placeholder="Enter branch mobile number"
                        pattern="[0-9]{10}"
                        maxLength={10}
                        autoComplete="tel"
                        required
                      />
                    </div>

                    <div className="grid gap-2">
                      <Label htmlFor="username">Username *</Label>
                      <Input
                        id="username"
                        name="username"
                        type="text"
                        placeholder="Enter username"
                        required
                      />
                    </div>

                    <div className="grid gap-2">
                      <Label htmlFor="password">Password *</Label>
                      <Input
                        id="password"
                        name="password"
                        type="text"
                        placeholder="Enter password"
                        required
                      />
                    </div>

                    {/* DatePicker for Expiration Date */}
                    <div className="grid gap-2">
                      {/* <Label htmlFor="expirationDate">Expiration Date</Label>
                      <DatePicker
                        selected={selectedDate}
                        onChange={setSelectedDate}
                        placeholderText="Select expiration date"
                        className="w-full"
                      /> */}
                      <ExpirationDatePicker
                        date={selectedDate}
                        onDateChange={setSelectedDate}
                        placeholder="Select expiration date"
                        minDate={new Date()}
                      />
                    </div>

                    {/* Full Access checkbox - only for superadmin, school, and branchGroup roles */}
                    {(isSuperAdmin || isSchoolRole || isBranchGroup) && (
                      <div className="flex items-center gap-3 mt-6">
                        <input
                          type="checkbox"
                          id="fullAccess"
                          name="fullAccess"
                          className="h-5 w-5"
                        />
                        <Label htmlFor="fullAccess">Full Access</Label>
                      </div>
                    )}
                  </div>

                  <DialogFooter>
                    <DialogClose asChild>
                      <Button ref={closeButtonRef} variant="outline">
                        Cancel
                      </Button>
                    </DialogClose>
                    <Button
                      type="submit"
                      disabled={addbranchMutation.isPending}
                    >
                      {addbranchMutation.isPending
                        ? "Saving..."
                        : "Save branch"}
                    </Button>
                  </DialogFooter>
                </form>
              </DialogContent>
            </Dialog>
          )}
        </section>
      </header>

      <section className="flex-1 min-h-0 flex flex-col">
        <CustomTable
          data={filteredData || []}
          columns={columns}
          columnVisibility={columnVisibility}
          onColumnVisibilityChange={setColumnVisibility}
          pageSizeArray={[10, 20, 50, "All"]}
          showSerialNumber={true}
          noDataMessage="No branches found"
          isLoading={isLoading}
          fullHeight={true}
          autoFitRows={true}
        />
      </section>

      <section>
        <div>
          {(isSuperAdmin || isSchoolRole || isBranchGroup) && (
            <Alert<branch>
              title="Are you absolutely sure?"
              description={`You are about to give ${accessTarget?.branchName} ${accessTarget?.fullAccess ? "limited" : "full"
                } access.`}
              actionButton={(target) => {
                accessMutation.mutate({
                  _id: target?._id,
                  fullAccess: !target?.fullAccess,
                });
              }}
              target={accessTarget}
              setTarget={setAccessTarget}
              butttonText="Confirm"
              dialogClassName="max-w-sm" // Reduced width
            />
          )}
        </div>

        <div>
          {deleteTarget && (
            <Alert<branch>
              title="Are you absolutely sure?"
              description={`This will permanently delete ${deleteTarget?.branchName} and all associated data.`}
              actionButton={(target) => {
                deletebranchMutation.mutate(target?._id);
                setDeleteTarget(null);
              }}
              target={deleteTarget}
              setTarget={setDeleteTarget}
              butttonText="Delete"
              dialogClassName="w-80" // Fixed width of 320px
            />
          )}
        </div>

        <div>
          {deactivateTarget && (
            <Dialog
              open={!!deactivateTarget}
              onOpenChange={(open) => {
                if (!open) {
                  setDeactivateTarget(null);
                  setIncludeParents(false);
                }
              }}
            >
              <DialogContent className="max-w-md w-full">
                <DialogHeader>
                  <DialogTitle>
                    {deactivateTarget.Active
                      ? "Deactivate Branch"
                      : "Activate Branch"}
                  </DialogTitle>
                </DialogHeader>

                <div className="py-2 text-sm text-gray-600 space-y-4">
                  <p>
                    Are you sure you want to{" "}
                    <span className="font-semibold text-gray-900">
                      {deactivateTarget.Active ? "deactivate" : "activate"}
                    </span>{" "}
                    branch{" "}
                    <span className="font-semibold text-gray-900">
                      &quot;{deactivateTarget.branchName}&quot;
                    </span>
                    ?
                  </p>

                  <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-amber-900">
                    <label className="flex items-start gap-3 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        className="mt-0.5 h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary cursor-pointer"
                        checked={includeParents}
                        onChange={(e) => setIncludeParents(e.target.checked)}
                      />
                      <div>
                        <span className="font-semibold text-sm block">
                          Also {deactivateTarget.Active ? "deactivate" : "activate"} all parents
                        </span>
                        <span className="text-xs text-amber-700 block mt-0.5">
                          {includeParents
                            ? `Both this branch and all associated parents will be ${
                                deactivateTarget.Active
                                  ? "deactivated"
                                  : "activated"
                              }.`
                            : `Only this branch will be ${
                                deactivateTarget.Active
                                  ? "deactivated"
                                  : "activated"
                              }. Parents status will remain unchanged.`}
                        </span>
                      </div>
                    </label>
                  </div>
                </div>

                <DialogFooter className="gap-2 sm:gap-0">
                  <Button
                    variant="outline"
                    onClick={() => {
                      setDeactivateTarget(null);
                      setIncludeParents(false);
                    }}
                    disabled={deactivateMutation.isPending}
                  >
                    Cancel
                  </Button>
                  <Button
                    variant={deactivateTarget.Active ? "destructive" : "default"}
                    className={
                      !deactivateTarget.Active
                        ? "bg-green-600 hover:bg-green-700 text-white"
                        : ""
                    }
                    onClick={() => {
                      deactivateMutation.mutate({
                        branch: deactivateTarget,
                        includeParents,
                      });
                    }}
                    disabled={deactivateMutation.isPending}
                  >
                    {deactivateMutation.isPending
                      ? "Processing..."
                      : deactivateTarget.Active
                      ? includeParents
                        ? "Deactivate Branch & Parents"
                        : "Deactivate Branch Only"
                      : includeParents
                      ? "Activate Branch & Parents"
                      : "Activate Branch Only"}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          )}
        </div>
      </section>

      <section>
        {editTarget && (
          <BranchEditDialog
            data={{
              ...editTarget,
              schoolId: typeof editTarget?.schoolId === "object" && editTarget?.schoolId !== null
                ? (editTarget?.schoolId as any)?._id
                : editTarget?.schoolId,
            }}
            isOpen={editDialogOpen}
            onClose={() => {
              setEditDialogOpen(false);
              setEditTarget(null);
              setIsVerified(false);
            }}
            onSave={handleSave}
            schoolOptions={schoolOptions}
            isVerified={isVerified}
            onVerificationRequired={(field) => {
              setCurrentProtectedField(field);
              setIsVerificationDialogOpen(true);
            }}
            isSuperAdmin={isSuperAdmin}
            isSchoolRole={isSchoolRole}
            updatebranchMutation={updatebranchMutation}
          />
        )}

        {moduleAccessTarget && (
          <ModuleAccessModal
            isOpen={moduleAccessOpen}
            onClose={() => {
              setModuleAccessOpen(false);
              setModuleAccessTarget(null);
            }}
            targetType="branch"
            targetId={moduleAccessTarget._id}
            targetName={moduleAccessTarget.branchName}
            initialAccess={(moduleAccessTarget as any).access}
            onSuccess={() => {
              queryClient.invalidateQueries({ queryKey: ["branches"] });
            }}
          />
        )}
      </section>
    </div>
  );
}
