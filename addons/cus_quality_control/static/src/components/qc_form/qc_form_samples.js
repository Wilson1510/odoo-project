/** @odoo-module **/

function renumberSampleNumbers(samples) {
    samples.forEach((sample, idx) => sample.sampleNumber = idx + 1);
}

function createEmptySample(sampleNumber, parameters) {
    const measurements = {};
    parameters.forEach((param) => {
        measurements[param.id] = {
            values: [{ value: "", uom_id: param.allowed_uoms?.[0]?.id || null, sequence: 1 }],
        };
    });

    return {
        _uid: `sample_${Date.now()}_${Math.random()}`,
        sampleNumber,
        measurements,
        note: "",
        files: [],
        existingPhotos: [],
    };
}

export function createInitialProductData(product) {
    const minSamples = 1;
    const samples = [];
    for (let i = 0; i < minSamples; i++) {
        samples.push(createEmptySample(i + 1, product.parameters));
    }
    return {
        samples,
        acceptance: "pending",
        rejection: null,
    };
}

export function appendSample(productData, parameters) {
    const newSampleNumber = productData.samples.length + 1;
    productData.samples.push(createEmptySample(newSampleNumber, parameters));
}

export function removeSampleByUid(productData, sampleUid, deletedSampleIds) {
    const sampleToDelete = productData.samples.find(s => s._uid === sampleUid);
    if (!sampleToDelete) {
        return false;
    }
    if (sampleToDelete._existingId) {
        deletedSampleIds.push(sampleToDelete._existingId);
    }
    productData.samples = productData.samples.filter(s => s._uid !== sampleUid);
    renumberSampleNumbers(productData.samples);
    return true;
}

export function setMeasurementCell(sample, paramId, valueIndex, value, uomId) {
    if (!sample) {
        return;
    }
    if (!sample.measurements[paramId]) {
        sample.measurements[paramId] = { values: [] };
    }
    sample.measurements[paramId].values[valueIndex] = {
        value: String(value),
        uom_id: uomId,
        sequence: valueIndex + 1,
    };
}

export function appendMeasurementReading(sample, paramId) {
    if (!sample) {
        return;
    }
    const currentValues = sample.measurements[paramId]?.values || [];
    const newValue = {
        value: "",
        uom_id: currentValues[0]?.uom_id || null,
        sequence: currentValues.length + 1,
    };
    sample.measurements[paramId] = {
        values: [...currentValues, newValue],
    };
}

export function removeMeasurementReading(sample, paramId, valueIndex) {
    const currentValues = sample?.measurements[paramId]?.values;
    if (!currentValues || currentValues.length <= 1) {
        return;
    }
    const newValues = currentValues.filter((_, idx) => idx !== valueIndex);
    newValues.forEach((v, idx) => (v.sequence = idx + 1));
    sample.measurements[paramId] = { values: newValues };
}

export function setSampleNote(sample, note) {
    if (sample) {
        sample.note = note;
    }
}

export function mergeFilesIntoSample(sample, files) {
    if (!sample) {
        return;
    }
    sample.files = [...sample.files, ...Array.from(files)];
}

export function removeSampleFileByIndex(sample, fileIndex) {
    if (!sample) {
        return;
    }
    sample.files = sample.files.filter((_, idx) => idx !== fileIndex);
}

export function removeExistingPhotoById(sample, photoId) {
    if (!sample) {
        return;
    }
    sample.existingPhotos = sample.existingPhotos.filter((p) => p.id !== photoId);
}
