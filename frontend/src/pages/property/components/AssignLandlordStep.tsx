import React from "react";
import { Controller } from "react-hook-form";
import LandlordAutocomplete from "../../../components/LandlordAutocomplete.tsx";

interface Props {
  control: any;
  errors: any;
  landlords: any[];
}

const AssignLandlordStep: React.FC<Props> = ({ control, errors, landlords }) => {
  return (
    <div>
      <Controller
        name="landlordId"
        control={control}
        render={({ field }) => (
          <LandlordAutocomplete
            landlords={landlords}
            value={landlords.find((l) => String(l.id) === String(field.value)) || null}
            onChange={(val) => field.onChange(val?.id || "")}
            error={!!errors.landlordId}
            helperText={errors.landlordId?.message}
          />
        )}
      />
    </div>
  );
};

export default AssignLandlordStep;
