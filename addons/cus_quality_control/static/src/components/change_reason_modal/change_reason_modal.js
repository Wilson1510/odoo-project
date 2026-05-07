/** @odoo-module **/

import { Component, useState } from "@odoo/owl";
import { useService } from "@web/core/utils/hooks";

export class ChangeReasonModal extends Component {
    static template = "cus_quality_control.ChangeReasonModal";
    
    static props = {
        show: { type: Boolean },
        onConfirm: { type: Function },
        onCancel: { type: Function },
    };
    
    setup() {
        this.notification = useService("notification");
        
        this.state = useState({
            reason: '',
        });
    }
    
    onReasonInput(ev) {
        this.state.reason = ev.target.value;
    }
    
    onCancelClick() {
        this.state.reason = '';
        this.props.onCancel();
    }
    
    onConfirmClick() {
        const reason = this.state.reason.trim();
        if (!reason) {
            this.notification.add('Mohon masukkan alasan perubahan data', {
                type: 'danger',
            });
            return;
        }
        
        this.props.onConfirm(reason);
        this.state.reason = '';
    }
}

