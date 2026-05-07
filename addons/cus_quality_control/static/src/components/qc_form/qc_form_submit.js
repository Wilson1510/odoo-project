/** @odoo-module **/

export function getSubmitPrerequisiteErrors(productData) {
    const errors = [];
    if (productData.acceptance === "pending") {
        errors.push("Mohon tentukan apakah barang diterima atau ditolak");
    }
    if (productData.acceptance === "rejected" && !productData.rejection) {
        errors.push("Data penolakan tidak lengkap. Mohon ulangi proses penolakan.");
    }
    return errors;
}

export function transformMeasurementsForSubmit(measurements) {
    const transformedMeasurements = {};
    for (const [paramId, paramData] of Object.entries(measurements || {})) {
        transformedMeasurements[paramId] = (paramData.values || []).map((v) => ({
            value: parseFloat(v.value) || 0,
            uom_id: v.uom_id,
            sequence: v.sequence,
        }));
    }
    return transformedMeasurements;
}

export function buildSamplesPayloadForSubmit(samples, attachmentIdsPerSample) {
    return samples.map((sample, idx) => ({
        sample_number: sample.sampleNumber,
        note: sample.note,
        attachment_ids: attachmentIdsPerSample[idx] || [],
        existing_attachment_ids: (sample.existingPhotos || []).map((p) => p.id),
        measurements: transformMeasurementsForSubmit(sample.measurements),
    }));
}

export function buildQcSubmitPayload({
    pickingId,
    moveId,
    productId,
    samples,
    rejection,
    editMode,
    deletedSampleIds,
    changeReason,
}) {
    return {
        picking_id: pickingId,
        product_data: {
            move_id: moveId,
            product_id: productId,
            samples,
            rejection,
        },
        edit_mode: editMode,
        deleted_sample_ids: deletedSampleIds,
        change_reason: changeReason ?? "",
    };
}

export async function uploadNewPhotosPerSample(qcService, pickingId, productName, samples) {
    const attachmentIdsPerSample = [];
    for (const sample of samples) {
        let attachmentIds = [];
        if (sample.files?.length > 0) {
            attachmentIds = await qcService.uploadPhotos(
                pickingId,
                `${productName} - Sampel #${sample.sampleNumber}`,
                sample.files
            );
        }
        attachmentIdsPerSample.push(attachmentIds);
    }
    return attachmentIdsPerSample;
}
