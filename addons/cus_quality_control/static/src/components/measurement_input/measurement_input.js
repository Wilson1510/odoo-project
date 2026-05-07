/** @odoo-module **/

import { Component } from "@odoo/owl";

export class MeasurementInput extends Component {
    static template = "cus_quality_control.MeasurementInput";
    
    static props = {
        parameter: { type: Object },
        values: { type: Array },
        availableUOMs: { type: Array },
        compact: { type: Boolean, optional: true },  // NEW: Compact mode for desktop table
        onValueChange: { type: Function },
        onUOMChange: { type: Function },
        onAddValue: { type: Function },
        onRemoveValue: { type: Function },
    };
    
    static defaultProps = {
        values: [],
        availableUOMs: [],
        compact: false,  // Default: mobile full-width layout
    };
    
    onValueInput(valueIndex, ev) {
        // Validate: Only allow positive float numbers (no letters, no zero, no negative)
        let value = ev.target.value;
        
        // Remove any non-numeric characters except decimal point
        value = value.replace(/[^0-9.]/g, '');
        
        // Prevent multiple decimal points
        const parts = value.split('.');
        if (parts.length > 2) {
            value = parts[0] + '.' + parts.slice(1).join('');
        }
        
        // If value is parsed as number, validate it's positive
        if (value !== '') {
            const numValue = parseFloat(value);
            if (!isNaN(numValue) && numValue <= 0) {
                // Don't allow 0 or negative values
                value = '';
            }
        }
        
        // Update the input element value to reflect cleaned value
        ev.target.value = value;
        
        const currentUomId = this.props.values[valueIndex]?.uom_id || (this.props.availableUOMs[0]?.id || null);
        this.props.onValueChange(valueIndex, value, currentUomId);
    }
    
    onUOMSelect(valueIndex, ev) {
        const uomId = parseInt(ev.target.value);
        this.props.onUOMChange(valueIndex, uomId);
    }
    
    addNewValue() {
        this.props.onAddValue();
    }
    
    removeValue(valueIndex) {
        if (this.props.values.length > 1) {
            this.props.onRemoveValue(valueIndex);
        }
    }
    
    canRemove() {
        return this.props.values.length > 1;
    }
}

