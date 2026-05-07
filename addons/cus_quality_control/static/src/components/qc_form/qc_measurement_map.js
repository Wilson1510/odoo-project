/** @odoo-module **/

export function mapExistingMeasurements(measurementsObj, parameters) {
    const measurements = {};

    parameters.forEach((param) => {
        const paramMeasurements = measurementsObj?.[param.id] || [];
        const valuesArray = Array.isArray(paramMeasurements) ? paramMeasurements : [];

        measurements[param.id] = {
            values:
                valuesArray.length > 0
                    ? valuesArray.map((v, idx) => ({
                          value:
                              v.value !== null && v.value !== undefined ? String(v.value) : "",
                          uom_id: v.uom_id,
                          sequence: v.sequence || idx + 1,
                      }))
                    : [{ value: "", uom_id: param.allowed_uoms?.[0]?.id, sequence: 1 }],
        };
    });

    return measurements;
}
