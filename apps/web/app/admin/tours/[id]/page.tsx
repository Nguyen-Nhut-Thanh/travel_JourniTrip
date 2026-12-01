"use client";

import { ScheduleManagement } from "@/components/schedules/schedule_table/AdminScheduleManagement";
import { TourBasicInfoCard } from "@/components/tours/tour_editor/AdminTourBasicInfoCard";
import { TourDetailsCard } from "@/components/tours/tour_editor/AdminTourDetailsCard";
import { AdminTourCostumesCard } from "@/components/tours/tour_editor/AdminTourCostumesCard";
import { TourSidebar } from "@/components/tours/tour_management/AdminTourSidebar";
import { TourEditorShell } from "@/components/tours/tour_editor/AdminTourEditorShell";

import { getAdminTransports } from "@/lib/catalogs/admin/api";
import { getAdminLocations } from "@/lib/locations/admin/api";
import { getAdminTourDetail, updateAdminTour } from "@/lib/tours/admin/api";
import { getTotalTourBookings, normalizeTourDetailForm } from "@/lib/tours/admin/forms";
import { useToast } from "@/lib/notifications/useToast";
import { Loader2 } from "lucide-react";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { LocationOption, TourDetailForm, TransportOption } from "shared";
import { isValidTourDuration } from 'shared';

export default function AdminTourDetailPage() {
  const { id } = useParams();
  const router = useRouter();
  const { success: showSuccess, error: showError } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [tour, setTour] = useState<TourDetailForm | null>(null);
  const [totalBookings, setTotalBookings] = useState(0);
  const [locations, setLocations] = useState<LocationOption[]>([]);
  const [transports, setTransports] = useState<TransportOption[]>([]);

  const hasLockedCoreFields = totalBookings > 0;

  const updateTour = (updater: (prev: TourDetailForm) => TourDetailForm) => {
    setTour((prev) => (prev ? updater(prev) : prev));
  };

  useEffect(() => {
    const loadData = async () => {
      setLoading(true);
      try {
        const [tourData, locationData, transportData] = await Promise.all([
          getAdminTourDetail<TourDetailForm>(String(id)),
          getAdminLocations<LocationOption>(),
          getAdminTransports<TransportOption>(),
        ]);

        const normalizedTour = normalizeTourDetailForm(tourData.tour);
        setTour(normalizedTour);
        setTotalBookings(getTotalTourBookings(normalizedTour));
        setLocations(locationData.items || []);
        setTransports(transportData.items || []);
      } catch {
      } finally {
        setLoading(false);
      }
    };

    void loadData();
  }, [id]);

  const handleSave = async () => {
    if (!tour) return;
    if (!hasLockedCoreFields && !isValidTourDuration(Number(tour.duration_days ?? 1), Number(tour.duration_nights ?? 0))) {
      showError('Số đêm chỉ được chênh tối đa 1 so với số ngày.');
      return;
    }

    const payload = { ...tour };

    if (hasLockedCoreFields) {
      delete payload.name;
      delete payload.duration_days;
      delete payload.duration_nights;
      delete payload.tour_type;
      delete payload.destinations;
    }

    setSaving(true);
    setSaved(false);
    try {
      await updateAdminTour(String(id), payload);
      setSaved(true);
      showSuccess("Lưu thay đổi thành công!");
      router.push("/admin/tours");
    } catch (requestError) {
      showError(
        requestError instanceof Error ? requestError.message : "Lỗi kết nối server",
      );
    } finally {
      setSaving(false);
    }
  };

  if (loading || !tour) {
    return (
      <div className="flex min-h-[400px] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
      </div>
    );
  }

  return (
    <TourEditorShell title="Chỉnh Sửa Tour" description={'Cập nhật thông tin và hoàn thiện hành trình: ' + (tour.name || '')} onBack={() => router.push('/admin/tours')}>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.8fr)_minmax(320px,1fr)] lg:justify-start">
        <div className="flex min-w-0 flex-col gap-4">
          <TourBasicInfoCard tour={tour} locations={locations} transports={transports} lockCoreFields={hasLockedCoreFields} onTourChange={updateTour} />
          <TourDetailsCard tour={tour} onTourChange={updateTour} />
          <AdminTourCostumesCard tour={tour} onTourChange={updateTour} />
        </div>
        <TourSidebar tour={tour} saving={saving} success={saved} lockCoreFields={hasLockedCoreFields} onSave={handleSave} onTourChange={updateTour} />
      </div>
      <div className="mt-4">
        <ScheduleManagement tourId={Number(id)} />
      </div>
    </TourEditorShell>
  );
}
