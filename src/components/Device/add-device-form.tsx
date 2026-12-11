"use client";

import React, { useEffect, useState, useMemo } from "react";
import { useForm, Controller, SubmitHandler } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Combobox, ComboboxItem } from "@/components/ui/combobox";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  useSchoolDropdown,
  useBranchDropdown,
  useRouteDropdown,
  useCategoryDropdown,
  useModelDropdown,
  DropdownItem,
  useDriverDropdown,
} from "@/hooks/useDropdown";
import { CalendarIcon, Eye, EyeOff, Loader2 } from "lucide-react";
import { useAddDeviceNew } from "@/hooks/device/useAddDevice(new)";
import { useAddDeviceOld } from "@/hooks/device/useAddDevice(old)";
import { useDebounce } from "@/hooks/useDebounce";
import { toast } from "sonner";
import { deviceApiService } from "@/services/api/deviceApiService";
import { DeviceFormData, deviceSchema } from "@/schemas/device.schema";
import { Calendar } from "../ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover";

interface AddDeviceFormProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editData?: any;
  pagination: any;
  sorting: any;
  filters: any;
}

export function AddDeviceForm({
  open,
  onOpenChange,
  editData,
  pagination,
  sorting,
  filters,
}: AddDeviceFormProps) {
  const isEditMode = !!editData;
  const [driverSearch, setDriverSearch] = useState("");
  const debouncedDriverSearch = useDebounce(driverSearch, 300);
  const [showPassword, setShowPassword] = useState(false);

  // Dynamic schema validation
  const schema = useMemo(() => {
    if (isEditMode && editData) {
      return deviceSchema.superRefine((data, ctx) => {
        const originalDate = editData.subscriptionEndDate || editData.expirationdate
          ? new Date(editData.subscriptionEndDate || editData.expirationdate).toDateString()
          : "";
        const currentDate = data.subscriptionEndDate ? new Date(data.subscriptionEndDate).toDateString() : "";
        if (originalDate !== currentDate && (!data.password || data.password.trim() === "")) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "Password is required for updating subscription date",
            path: ["password"],
          });
        }
      });
    }
    return deviceSchema;
  }, [isEditMode, editData]);

  // Form setup
  const {
    control,
    handleSubmit,
    watch,
    reset,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<DeviceFormData>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: "",
      uniqueId: "",
      sim: "",
      schoolId: "",
      branchId: "",
      routeObjId: "",
      category: "",
      model: "",
      driverObjId: "",
      speed: 0,
      average: 0,
      keyFeature: false,
      subscriptionEndDate: "",
      password: "",
    },
  });

  const formatDateToZ = (date: Date) => {
    const utcDate = new Date(
      Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0)
    );

    return utcDate.toISOString();
  };

  const formatDateForUI = (dateStr: string) =>
    new Date(dateStr).toLocaleDateString("en-GB");

  // Watch form fields for dependent dropdowns
  const selectedSchoolId = watch("schoolId");
  const selectedBranchId = watch("branchId");
  const watchSubscriptionEndDate = watch("subscriptionEndDate");

  const isExpirationDateChanged = useMemo(() => {
    if (!isEditMode || !editData) return false;
    const original = editData.subscriptionEndDate || editData.expirationdate
      ? new Date(editData.subscriptionEndDate || editData.expirationdate).toDateString()
      : "";
    const current = watchSubscriptionEndDate
      ? new Date(watchSubscriptionEndDate).toDateString()
      : "";
    return original !== current;
  }, [isEditMode, editData, watchSubscriptionEndDate]);

  // Dropdown hooks
  const { data: schools, isLoading: isLoadingSchools } =
    useSchoolDropdown(open);
  const {
    data: branches,
    isLoading: isLoadingBranches,
    isFetching: isFetchingBranches,
  } = useBranchDropdown(selectedSchoolId, open && !!selectedSchoolId);
  const {
    data: routes,
    isLoading: isLoadingRoutes,
    isFetching: isFetchingRoutes,
  } = useRouteDropdown(selectedBranchId, open && !!selectedBranchId);
  const { data: categories, isLoading: isLoadingCategories } =
    useCategoryDropdown(open);
  const { data: models, isLoading: isLoadingModels } = useModelDropdown(open);

  // driverObjId dropdown with infinite scroll
  const {
    data: driversData,
    isLoading: isLoadingDrivers,
    isFetching: isFetchingDrivers,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useDriverDropdown(
    open && !!selectedBranchId,
    debouncedDriverSearch,
    selectedBranchId
  );

  // Mutations
  const {
    createDevice,
    updateDevice,
    updateExpirationDate,
    isCreateDeviceLoading,
    isUpdateDeviceLoading,
    isUpdateExpirationLoading,
  } = useAddDeviceNew(pagination, sorting, filters);
  const { mutateAsync: createOldDevice } = useAddDeviceOld();

  // Reset dependent dropdowns when parent changes
  useEffect(() => {
    // If we're changing the school (even to empty), clear branch, route, driver
    // In edit mode, we skip the VERY FIRST render (when form is just populated),
    // but we can track dirty state or simply rely on the fact that if selectedSchoolId
    // changes AFTER initial population, we clear children. 
    // Wait, the easiest way to handle this without complex refs is just handling the
    // value change explicitly in the Combobox onChange for school and branch, OR
    // using a previous value ref.

    // Let's modify the onValueChange directly in the JSX instead of using useEffect 
    // to avoid clearing data during initial edit population.
  }, [selectedSchoolId, setValue, isEditMode]);

  useEffect(() => {
    // Handled in onChange
  }, [selectedBranchId, setValue, isEditMode]);

  // Populate form for edit mode
  useEffect(() => {
    if (open && editData) {
      console.log("Edit data:", editData);
      reset({
        name: editData.name || "",
        uniqueId: editData.uniqueId || "",
        sim: editData.sim || "",
        schoolId: editData.schoolId?._id || "",
        branchId: editData.branchId?._id || "",
        routeObjId: editData.routeObjId?._id || "",
        category: editData.category || "",
        model: editData.model || "",
        driverObjId: editData.driverObjId?._id || "",
        speed: editData.speed || 0,
        average: editData.average || 0,
        keyFeature: editData.keyFeature ?? false,
        subscriptionEndDate: editData.subscriptionEndDate || editData.expirationdate || "",
        password: "",
      });
    } else if (open && !editData) {
      reset({
        name: "",
        uniqueId: "",
        sim: "",
        schoolId: "",
        branchId: "",
        routeObjId: "",
        category: "",
        model: "",
        driverObjId: "",
        speed: 0,
        average: 0,
        keyFeature: false,
        subscriptionEndDate: "",
        password: "",
      });
    }
  }, [open, editData, reset]);

  // Transform dropdown data to ComboboxItem format with proper null safety
  const transformToComboboxItems = (
    items: DropdownItem[] | undefined,
    type?: "category" | "model"
  ): ComboboxItem[] => {
    if (!items || !Array.isArray(items)) return [];

    return items.map((item) => {
      if (type === "category") {
        const categoryName = item?.categoryName || item?.name || "";
        return {
          value: item?._id || categoryName || "unknown-category",
          label: categoryName || "Unknown Category",
        };
      }

      if (type === "model") {
        const modelName = item?.modelName || item?.name || "";
        return {
          value: item?._id || modelName || "unknown-model",
          label: modelName || "Unknown Model",
        };
      }

      return {
        value: item?._id || "",
        label:
          item?.name ||
          item?.schoolName ||
          item?.branchName ||
          item?.routeNumber ||
          "Unknown",
      };
    });
  };

  const schoolItems = [
    { value: "none", label: "None (Deselect)" },
    ...transformToComboboxItems(schools),
  ];
  const branchItems = [
    { value: "none", label: "None (Deselect)" },
    ...transformToComboboxItems(branches),
  ];
  const routeItems = transformToComboboxItems(routes);
  const categoryItems = transformToComboboxItems(categories, "category");
  const modelItems = transformToComboboxItems(models, "model");

  // Transform driverObjId data from infinite query pages + add edit driverObjId if exists
  const driverItems: ComboboxItem[] = useMemo(() => {
    const drivers = driversData
      ? driversData.pages.flatMap((page) =>
        (page.data || []).map((driverObjId: DropdownItem) => ({
          value: driverObjId._id || "",
          label: driverObjId.driverName || "Unknown driverObjId",
        }))
      )
      : [];

    if (isEditMode && editData?.driverObjId?._id) {
      const driverExists = drivers.some(
        (d) => d.value === editData.driverObjId._id
      );

      if (!driverExists) {
        drivers.unshift({
          value: editData.driverObjId._id,
          label: editData.driverObjId.driverName || "Selected driverObjId",
        });
      }
    }

    return drivers;
  }, [driversData, isEditMode, editData?.driverObjId]);

  // Submit handler
  const onSubmit: SubmitHandler<DeviceFormData> = async (data) => {
    console.log("Submitted data:", data);
    try {
      const routeId = data?.routeObjId || editData?.routeObjId?._id;
      const driverId = data?.driverObjId || editData?.driverObjId?._id;

      // -------------------------------------------------------
      // 1️⃣ CHECK IF VALUES CHANGED (only in edit mode)
      // -------------------------------------------------------
      const routeChanged = isEditMode
        ? data.routeObjId !== editData?.routeObjId?._id
        : true; // Always check in create mode

      const driverChanged = isEditMode
        ? data.driverObjId !== editData?.driverObjId?._id
        : true; // Always check in create mode

      // -------------------------------------------------------
      // 2️⃣ CHECK ROUTE ASSIGNMENT (only if changed)
      // -------------------------------------------------------
      if (routeId && routeChanged) {
        const check = await deviceApiService.checkRouteAssign(routeId);
        console.log("❌ [RouteCheck] response:", check);

        if (check?.assigned) {
          console.log("⛔ Route is already assigned to another device.");
          const confirmed = confirm(
            `${check.message}. Do you still want to continue?`
          );

          if (!confirmed) {
            console.log("⛔ User cancelled route assignment.");
            return; // Stop submit
          }
        }
      }

      // -------------------------------------------------------
      // 3️⃣ CHECK driverObjId ASSIGNMENT (only if changed)
      // -------------------------------------------------------
      if (driverId && driverChanged) {
        const check = await deviceApiService.checkDriverAssign(driverId);
        console.log("❌ [DriverCheck] response:", check);

        if (check?.assigned) {
          console.log("⛔ driverObjId is already assigned to another device.");
          const confirmed = confirm(
            `${check.message}. Do you still want to continue?`
          );

          if (!confirmed) {
            console.log("⛔ User cancelled driverObjId assignment.");
            return; // Stop submit
          }
        }
      }

      // -------------------------------------------------------
      // 4️⃣ IF NOT CANCELLED → Continue with CREATE or UPDATE
      // -------------------------------------------------------

      if (isEditMode) {
        // UPDATE PAYLOAD
        const payload = {
          name: data.name,
          uniqueId: data.uniqueId,
          sim: data.sim,
          schoolId: data.schoolId || null,
          branchId: data.branchId || null,
          routeObjId: data.routeObjId || null,
          category: data.category,
          model: data.model,
          driverObjId: data.driverObjId || null,
          speed: data.speed,
          average: data.average,
          keyFeature: data.keyFeature,
          subscriptionEndDate: data.subscriptionEndDate,
        };

        // 1️⃣ UPDATE EXPIRATION VIA NEW API FIRST (Validates password) (Only if expiration date changed)
        if (isExpirationDateChanged) {
          await updateExpirationDate({
            uniqueIds: [data.uniqueId],
            payload: {
              expirationdate: data.subscriptionEndDate,
              password: data.password,
            },
          });
        }

        // 2️⃣ UPDATE NEW API
        await updateDevice({ id: editData._id, payload });

        // 3️⃣ UPDATE OLD API IF deviceId EXISTS
        if (editData.deviceId) {
          const { updateDeviceOld } = await import(
            "@/hooks/device/useAddDevice(old)"
          );
          await updateDeviceOld(editData.deviceId, {
            name: data.name,
            uniqueId: data.uniqueId,
            model: data.model,
            category: data.category,
            sim: data.sim,
          });
        }
      } else {
        // CREATE MODE (same as before)
        const oldApiPayload = {
          name: data.name,
          uniqueId: data.uniqueId,
          phone: data.sim,
          model: data.model,
          category: data.category,
        };

        const oldApiResponse = await createOldDevice(oldApiPayload);

        if (!oldApiResponse?.id) {
          throw new Error("Old API failed to return device ID");
        }

        const newApiPayload = {
          name: data.name,
          uniqueId: data.uniqueId,
          sim: data.sim,
          schoolId: data.schoolId,
          branchId: data.branchId,
          routeObjId: data.routeObjId || undefined,
          category: data.category,
          model: data.model,
          deviceId: oldApiResponse.id,
          driverObjId: data.driverObjId || undefined,
          speed: data.speed,
          average: data.average,
          keyFeature: data.keyFeature,
          subscriptionEndDate: data.subscriptionEndDate,
        };

        await createDevice(newApiPayload);
      }

      onOpenChange(false);
      reset();
    } catch (error: any) {
      console.error("❌ Form submission error:", error);
      toast.error(error?.response?.data?.message || error?.message || "Failed to process device request");
    }
  };

  const isLoading = isCreateDeviceLoading || isUpdateDeviceLoading || isUpdateExpirationLoading;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {isEditMode ? "Edit Device" : "Add New Device"}
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Device Name */}
            <div className="space-y-2">
              <Label htmlFor="name">
                Vehicle Name <span className="text-red-500">*</span>
              </Label>
              <Controller
                name="name"
                control={control}
                render={({ field }) => (
                  <Input
                    {...field}
                    id="name"
                    placeholder="Enter vehicle name"
                    disabled={isLoading}
                  />
                )}
              />
              {errors.name && (
                <p className="text-sm text-red-500">{errors.name.message}</p>
              )}
            </div>

            {/* IMEI No */}
            <div className="space-y-2">
              <Label htmlFor="uniqueId">
                IMEI Number <span className="text-red-500">*</span>
              </Label>
              <Controller
                name="uniqueId"
                control={control}
                render={({ field }) => (
                  <Input
                    {...field}
                    id="uniqueId"
                    placeholder="Enter IMEI number"
                    disabled={isLoading}
                    onChange={(e) =>
                      field.onChange(e.target.value.replace(/\s+/g, ""))
                    }
                    onKeyDown={(e) => {
                      if (e.key === " ") e.preventDefault();
                    }}
                  />
                )}
              />
              {errors.uniqueId && (
                <p className="text-sm text-red-500">
                  {errors.uniqueId.message}
                </p>
              )}
            </div>

            {/* SIM Number */}
            <div className="space-y-2">
              <Label htmlFor="sim">
                SIM Number <span className="text-red-500">*</span>
              </Label>
              <Controller
                name="sim"
                control={control}
                render={({ field }) => (
                  <Input
                    {...field}
                    id="sim"
                    type="number"
                    placeholder="Enter SIM number"
                    disabled={isLoading}
                    onChange={(e) =>
                      field.onChange(e.target.value.replace(/\s+/g, ""))
                    }
                    onKeyDown={(e) => {
                      if (e.key === " ") e.preventDefault();
                    }}
                  />
                )}
              />
              {errors.sim && (
                <p className="text-sm text-red-500">{errors.sim.message}</p>
              )}
            </div>

            {/* School */}
            <div className="space-y-2">
              <Label>
                School <span className="text-red-500">*</span>
              </Label>
              <Controller
                name="schoolId"
                control={control}
                render={({ field }) => (
                  <Combobox
                    items={schoolItems}
                    value={field.value}
                    onValueChange={(val) => {
                      const newValue = (val === "none" || val === undefined) ? "" : val;
                      if (newValue !== field.value) {
                        field.onChange(newValue);
                        // Also clear dependent fields
                        setValue("branchId", "");
                        setValue("routeObjId", "");
                        setValue("driverObjId", "");
                      }
                    }}
                    placeholder="Select school"
                    searchPlaceholder="Search schools..."
                    emptyMessage="No school found"
                    width="w-full"
                    disabled={isLoadingSchools || isLoading}
                  />
                )}
              />
              {errors.schoolId && (
                <p className="text-sm text-red-500">
                  {errors.schoolId.message}
                </p>
              )}
            </div>

            {/* Branch */}
            <div className="space-y-2">
              <Label>
                Branch <span className="text-red-500">*</span>
              </Label>
              <Controller
                name="branchId"
                control={control}
                render={({ field }) => (
                  <Combobox
                    key={field.value || 'empty'}
                    items={branchItems}
                    value={field.value}
                    onValueChange={(val) => {
                      const newValue = (val === "none" || val === undefined) ? "" : val;
                      if (newValue !== field.value) {
                        field.onChange(newValue);
                        // Also clear dependent fields
                        setValue("routeObjId", "");
                        setValue("driverObjId", "");
                      }
                    }}
                    placeholder={
                      !selectedSchoolId
                        ? "Select school first"
                        : "Select branch"
                    }
                    searchPlaceholder="Search branches..."
                    emptyMessage={
                      isFetchingBranches ? "Loading..." : "No branch found"
                    }
                    width="w-full"
                    disabled={
                      !selectedSchoolId ||
                      isLoadingBranches ||
                      isFetchingBranches ||
                      isLoading
                    }
                  />
                )}
              />
              {errors.branchId && (
                <p className="text-sm text-red-500">
                  {errors.branchId.message}
                </p>
              )}
            </div>

            {/* Route */}
            <div className="space-y-2">
              <Label>Route</Label>
              <Controller
                name="routeObjId"
                control={control}
                render={({ field }) => (
                  <Combobox
                    key={field.value || 'empty'}
                    items={routeItems}
                    value={field.value}
                    onValueChange={field.onChange}
                    placeholder={
                      !selectedBranchId ? "Select branch first" : "Select route"
                    }
                    searchPlaceholder="Search routes..."
                    emptyMessage={
                      isFetchingRoutes ? "Loading..." : "No route found"
                    }
                    width="w-full"
                    disabled={
                      !selectedBranchId ||
                      isLoadingRoutes ||
                      isFetchingRoutes ||
                      isLoading
                    }
                  />
                )}
              />
            </div>

            {/* Driver Name */}
            <div className="space-y-2">
              <Label>Driver</Label>
              <Controller
                name="driverObjId"
                control={control}
                render={({ field }) => (
                  <Combobox
                    key={field.value || 'empty'}
                    items={driverItems}
                    value={field.value}
                    onValueChange={field.onChange}
                    placeholder={
                      !selectedBranchId
                        ? "Select branch first"
                        : "Select driver"
                    }
                    searchPlaceholder="Search drivers..."
                    emptyMessage={
                      isFetchingDrivers ? "Loading..." : "No driver found"
                    }
                    width="w-full"
                    disabled={
                      !selectedBranchId ||
                      isLoadingDrivers ||
                      isFetchingDrivers ||
                      isLoading
                    }
                    // onSearchChange={setDriverSearch}
                    onReachEnd={() => {
                      if (hasNextPage && !isFetchingNextPage) {
                        fetchNextPage();
                      }
                    }}
                    isLoadingMore={isFetchingNextPage}
                  />
                )}
              />
            </div>

            {/* Category */}
            <div className="space-y-2">
              <Label>
                Category <span className="text-red-500">*</span>
              </Label>
              <Controller
                name="category"
                control={control}
                render={({ field }) => (
                  <Combobox
                    items={categoryItems}
                    value={field.value}
                    onValueChange={field.onChange}
                    placeholder="Select category"
                    searchPlaceholder="Search categories..."
                    emptyMessage="No category found"
                    width="w-full"
                    disabled={isLoadingCategories || isLoading}
                  />
                )}
              />
              {errors.category && (
                <p className="text-sm text-red-500">
                  {errors.category.message}
                </p>
              )}
            </div>

            {/* Model */}
            <div className="space-y-2">
              <Label>
                Model <span className="text-red-500">*</span>
              </Label>
              <Controller
                name="model"
                control={control}
                render={({ field }) => (
                  <Combobox
                    items={modelItems}
                    value={field.value}
                    onValueChange={field.onChange}
                    placeholder="Select model"
                    searchPlaceholder="Search models..."
                    emptyMessage="No model found"
                    width="w-full"
                    disabled={isLoadingModels || isLoading}
                  />
                )}
              />
              {errors.model && (
                <p className="text-sm text-red-500">{errors.model.message}</p>
              )}
            </div>

            {/* Overspeed */}
            <div className="space-y-2">
              <Label htmlFor="overspeed">Overspeed Limit (km/h)</Label>
              <Controller
                name="speed"
                control={control}
                render={({ field }) => (
                  <Input
                    {...field}
                    id="overspeed"
                    type="number"
                    placeholder="Enter overspeed limit"
                    disabled={isLoading}
                  />
                )}
              />
              {errors.speed && (
                <p className="text-sm text-red-500">{errors.speed.message}</p>
              )}
            </div>

            {/* Average */}
            <div className="space-y-2">
              <Label htmlFor="average">Average (km/l)</Label>
              <Controller
                name="average"
                control={control}
                render={({ field }) => (
                  <Input
                    {...field}
                    id="average"
                    type="number"
                    placeholder="Enter average speed"
                    disabled={isLoading}
                  />
                )}
              />
              {errors.average && (
                <p className="text-sm text-red-500">{errors.average.message}</p>
              )}
            </div>

            <div className="space-y-1">
              <label className="text-sm font-medium">
                Subscription End Date <span className="text-red-500">*</span>
              </label>

              <Controller
                name="subscriptionEndDate"
                control={control}
                render={({ field }) => {
                  const selectedDate = field.value
                    ? new Date(field.value)
                    : undefined;

                  return (
                    <>
                      <Popover modal>
                        <PopoverTrigger asChild>
                          <Button
                            variant="outline"
                            className={`w-full justify-start text-left font-normal ${!field.value ? "text-muted-foreground" : ""
                              }`}
                            disabled={isLoading}
                          >
                            <CalendarIcon className="mr-2 h-4 w-4" />
                            {field.value ? (
                              formatDateForUI(field.value)
                            ) : (
                              <span>Select end date</span>
                            )}
                          </Button>
                        </PopoverTrigger>

                        <PopoverContent
                          className="w-auto p-0 z-[9999]"
                          align="start"
                        >
                          <Calendar
                            mode="single"
                            selected={selectedDate}
                            onSelect={(date) => {
                              if (date) {
                                field.onChange(formatDateToZ(date));
                              }
                            }}
                            // disabled={(date) =>
                            //   date < new Date(new Date().setHours(0, 0, 0, 0))
                            // }
                            captionLayout="dropdown"
                            // fromYear={new Date().getFullYear()}
                            toYear={new Date().getFullYear() + 20}
                          />
                        </PopoverContent>
                      </Popover>

                      {errors.subscriptionEndDate && (
                        <p className="text-sm text-red-500">
                          {errors.subscriptionEndDate.message}
                        </p>
                      )}
                    </>
                  );
                }}
              />
            </div>

            {isEditMode && isExpirationDateChanged && (
              <div className="space-y-2">
                <Label htmlFor="password">
                  Subscription Password <span className="text-red-500">*</span>
                </Label>
                <div className="relative">
                  <Controller
                    name="password"
                    control={control}
                    render={({ field }) => (
                      <Input
                        {...field}
                        id="password"
                        type={showPassword ? "text" : "password"}
                        placeholder="Enter password for subscription update"
                        className="pr-10"
                        disabled={isLoading}
                      />
                    )}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700 focus:outline-none cursor-pointer"
                    disabled={isLoading}
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
                {errors.password && (
                  <p className="text-sm text-red-500">{errors.password.message}</p>
                )}
              </div>
            )}

            <div className="flex items-center gap-2 mt-4">
              <Controller
                name="keyFeature"
                control={control}
                render={({ field }) => (
                  <Checkbox
                    id="keyFeature"
                    checked={field.value}
                    onCheckedChange={field.onChange}
                    disabled={isLoading}
                  />
                )}
              />
              <Label
                htmlFor="keyFeature"
                className="cursor-pointer font-normal"
              >
                Enable Key Feature
              </Label>
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="cursor-pointer"
              onClick={() => onOpenChange(false)}
              disabled={isLoading}
            >
              Cancel
            </Button>

            <Button
              type="submit"
              className="cursor-pointer"
              disabled={isLoading}
            >
              {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {isEditMode ? "Update Device" : "Add Device"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
