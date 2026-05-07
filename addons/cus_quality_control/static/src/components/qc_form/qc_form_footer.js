/** @odoo-module **/

import { Component } from "@odoo/owl";

export class QcFormFooter extends Component {
    static template = "cus_quality_control.QcFormFooter";

    static props = {
        layoutMode: { type: String },
        submitButtonText: { type: String },
        isSubmitting: { type: Boolean },
        onSubmit: { type: Function },
        onBack: { type: Function },
    };
}
