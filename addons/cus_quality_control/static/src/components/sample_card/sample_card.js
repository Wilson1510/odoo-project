/** @odoo-module **/

import { Component, useState } from "@odoo/owl";
import { MeasurementInput } from "../measurement_input/measurement_input";
import { PhotoUploader } from "../photo_uploader/photo_uploader";

export class SampleCard extends Component {
    static template = "cus_quality_control.SampleCard";
    static components = { MeasurementInput, PhotoUploader };
    
    static props = {
        sampleNumber: { type: Number },
        sampleIndex: { type: Number },
        sample: { type: Object },
        parameters: { type: Array },
        productId: { type: Number },
        canDelete: { type: Boolean, optional: true },
        minSamples: { type: Number, optional: true },
        layoutMode: { type: String, optional: true },  // 'mobile' | 'desktop'
        // Callbacks
        onRemove: { type: Function },
        onMeasurementChange: { type: Function },
        onAddMeasurementValue: { type: Function },
        onRemoveMeasurementValue: { type: Function },
        onNoteChange: { type: Function },
        onFilesAdd: { type: Function, optional: true },
        onFileRemove: { type: Function, optional: true },
        onExistingPhotoRemove: { type: Function, optional: true },
    };
    
    static defaultProps = {
        canDelete: true,
        minSamples: 1,
        layoutMode: 'mobile',  // Default to mobile
    };
    
    setup() {
        this.state = useState({
            showPhotoModal: false,
            currentPhotoParam: null,
            currentPhotoValueIndex: null,
        });
    }
    
    // ============================================================
    // GETTERS
    // ============================================================
    
    get canRemove() {
        return this.props.canDelete;
    }
    
    get shouldUseDesktopLayout() {
        // Simple: desktop mode = true, mobile mode (default) = false
        return this.props.layoutMode === 'desktop';
    }
    
    get isComplete() {
        // Check if all required values are filled
        for (const param of this.props.parameters) {
            const values = this.props.sample.measurements[param.id]?.values || [];
            if (values.length === 0) return false;
            for (const val of values) {
                if (!val.value || !val.uom_id) return false;
            }
        }
        return true;
    }
    
    getParameterValues(paramId) {
        return this.props.sample.measurements[paramId]?.values || [];
    }
    
    getAvailableUOMs(param) {
        return param.allowed_uoms || [];
    }
    
    // ============================================================
    // EVENT HANDLERS - MeasurementInput
    // ============================================================
    
    onValueChange(paramId, valueIndex, value, uomId) {
        this.props.onMeasurementChange(
            this.props.productId,
            this.props.sampleIndex,
            paramId,
            valueIndex,
            value,
            uomId
        );
    }
    
    onUOMChange(paramId, valueIndex, uomId) {
        const currentValue = this.getParameterValues(paramId)[valueIndex]?.value || 0;
        this.props.onMeasurementChange(
            this.props.productId,
            this.props.sampleIndex,
            paramId,
            valueIndex,
            currentValue,
            uomId
        );
    }
    
    onAddValue(paramId) {
        this.props.onAddMeasurementValue(
            this.props.productId,
            this.props.sampleIndex,
            paramId
        );
    }
    
    onRemoveValue(paramId, valueIndex) {
        this.props.onRemoveMeasurementValue(
            this.props.productId,
            this.props.sampleIndex,
            paramId,
            valueIndex
        );
    }
    
    // ============================================================
    // EVENT HANDLERS - Sample
    // ============================================================
    
    onRemoveClick() {
        // Pass _uid for stable identification across re-renders
        this.props.onRemove(this.props.productId, this.props.sample._uid);
    }
    
    onNoteInput(ev) {
        this.props.onNoteChange(
            this.props.productId,
            this.props.sampleIndex,
            ev.target.value
        );
    }
    
    // ============================================================
    // EVENT HANDLERS - Photo
    // ============================================================
    
    onPhotoAdd(file) {
        if (this.props.onFilesAdd) {
            // Convert single file to array for compatibility
            this.props.onFilesAdd(
                this.props.productId,
                this.props.sampleIndex,
                [file]
            );
        }
    }
    
    onPhotoRemove(fileIndex) {
        if (this.props.onFileRemove) {
            this.props.onFileRemove(
                this.props.productId,
                this.props.sampleIndex,
                fileIndex
            );
        }
    }
    
    onExistingPhotoRemove(photoId) {
        if (this.props.onExistingPhotoRemove) {
            this.props.onExistingPhotoRemove(
                this.props.productId,
                this.props.sampleIndex,
                photoId
            );
        }
    }
}

