"use client";

import { TourBasicInfoCard } from "@/components/tours/tour_editor/AdminTourBasicInfoCard";
import { ScheduleManagement } from "@/components/schedules/schedule_table/AdminScheduleManagement";
import { TourSidebar } from "@/components/tours/tour_management/AdminTourSidebar";
import { TourEditorShell } from "@/components/tours/tour_editor/AdminTourEditorShell";

import { TourDetailsCard } from "@/components/tours/tour_editor/AdminTourDetailsCard";
import { AdminTourCostumesCard } from "@/components/tours/tour_editor/AdminTourCostumesCard";
import { getAdminTransports } from "@/lib/catalogs/admin/api";
import { getAdminLocations } from "@/lib/locations/admin/api";
import { createAdminTour } from "@/lib/tours/admin/api";
import { useToast } from "@/lib/notifications/useToast";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { LocationOption, TransportOption, TourAmenity, TourCancellationTiersConfig } from 'shared';
import {
  DEFAULT_HOLIDAY_POLICY_TEXT,
  DEFAULT_WEEKDAY_POLICY_TEXT,
  HOLIDAY_CANCELLATION_TIERS,
  WEEKDAY_CANCELLATION_TIERS,
  isValidTourDuration,
} from 'shared';

export default function AdminTourCreatePage() {
  const router = useRouter();
  const { success, error: showError } = useToast();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [locations, setLocations] = useState<LocationOption[]>([]);
  const [transports, setTransports] = useState<TransportOption[]>([]);

  const [form, setForm] = useState({
    code: "",
    name: "",
    summary: "",
    description: "",
    duration_days: 1,
    duration_nights: 0,
    base_price: 0,
    single_room_surcharge: 0,
    departure_location: 0,
    transport_id: 0,
    tour_type: "domestic",
    images: [] as string[],
    destinations: [] as number[],
    tour_amenities: [] as TourAmenity[],
    policy_contents: {
      weekday: DEFAULT_WEEKDAY_POLICY_TEXT,
      holiday: DEFAULT_HOLIDAY_POLICY_TEXT,
    },
    cancellation_tiers: {
      weekday: WEEKDAY_CANCELLATION_TIERS,
      holiday: HOLIDAY_CANCELLATION_TIERS,
    } as TourCancellationTiersConfig,
    cut_off_hours: 24 as number | undefined,
    vibes: [] as string[],
    has_local_costume: false,
    costumes: [] as import("shared").TourCostumePayload[],
  });

  useEffect(() => {
    const loadOptions = async () => {
      setLoading(true);
      try {
        const [locationData, transportData] = await Promise.all([
          getAdminLocations<LocationOption>(),
          getAdminTransports<TransportOption>(),
        ]);

        setLocations(locationData.items || []);
        if ((locationData.items || []).length > 0) {
          setForm((prev) => ({
            ...prev,
            departure_location: locationData.items![0].location_id,
          }));
        }

        setTransports(transportData.items || []);
        if ((transportData.items || []).length > 0) {
          setForm((prev) => ({
            ...prev,
            transport_id: transportData.items![0].transport_id,
          }));
        }
      } catch {
      } finally {
        setLoading(false);
      }
    };

    void loadOptions();
  }, []);

  const handleCreate = async () => {
    if (!isValidTourDuration(form.duration_days, form.duration_nights)) {
      showError('Số đêm chỉ được chênh tối đa 1 so với số ngày.');
      return;
    }

    if (!form.code.trim()) {
      showError("Vui lòng nhập mã tour (VD: VN-MB-001)");
      return;
    }

    if (!form.name.trim()) {
      showError("Vui lòng nhập tên tour du lịch");
      return;
    }

    if (!form.description.trim()) {
      showError("Vui lòng nhập mô tả cho tour");
      return;
    }

    if (form.base_price <= 0) {
      showError("Vui lòng nhập giá cơ bản cho tour du lịch");
      return;
    }

    if (form.destinations.length === 0) {
      showError("Vui lòng chọn ít nhất một điểm đến cho hành trình");
      return;
    }

    setSaving(true);
    try {
      await createAdminTour({
        ...form,
        cut_off_hours:
          form.cut_off_hours ?? 24,
      });
      success("Đã tạo tour mới thành công!");
      router.push("/admin/tours");
    } catch (requestError) {
      showError(
        requestError instanceof Error ? requestError.message : "Lỗi kết nối server",
      );
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[400px] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
      </div>
    );
  }

  return (
    <TourEditorShell title="Thêm Tour Mới" description="Tạo tour du lịch mới cho website. Điền đầy đủ thông tin để tour hiển thị chuyên nghiệp và thu hút hơn." onBack={() => router.push('/admin/tours')}>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.8fr)_minmax(320px,1fr)] lg:justify-start">
        <div className="flex min-w-0 flex-col gap-4">
          <TourBasicInfoCard mode="create" tour={form} locations={locations} transports={transports} onTourChange={setForm} />
          <TourDetailsCard tour={form} onTourChange={setForm} />
          <AdminTourCostumesCard tour={form} onTourChange={setForm} />
        </div>
        <TourSidebar mode="create" tour={form} saving={saving} success={false} onSave={handleCreate} onTourChange={setForm} />
      </div>
      <div className="mt-4">
        <ScheduleManagement />
      </div>
    </TourEditorShell>
  );
}
