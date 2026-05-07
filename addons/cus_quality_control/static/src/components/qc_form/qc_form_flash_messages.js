/** @odoo-module **/

import { Component } from "@odoo/owl";

export class QcFormFlashMessages extends Component {
    static template = "cus_quality_control.QcFormFlashMessages";

    static props = {
        successMessage: { type: String, optional: true },
        errorMessage: { type: String, optional: true },
    };

    static defaultProps = {
        successMessage: "",
        errorMessage: "",
    };
}
