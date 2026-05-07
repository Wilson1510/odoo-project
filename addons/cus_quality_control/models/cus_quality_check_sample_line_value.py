# -*- coding: utf-8 -*-
from odoo import api, fields, models


class QualityCheckSampleLineValue(models.Model):
    _name = 'cus.quality.check.sample.line.value'
    _order = 'sequence, id'

    sample_line_id = fields.Many2one(
        'cus.quality.check.sample.line',
        string='Sample Line',
        required=True,
        ondelete='cascade',
        index=True,
        help='Link to the parent sample line (parameter)'
    )

    value = fields.Float(
        string='Measured Value',
        required=True,
        digits='Product Unit of Measure',
        help='The individual measured value for this parameter'
    )

    uom_id = fields.Many2one(
        'uom.uom',
        string='Unit of Measure',
        help='Unit of measure for this specific value'
    )

    sequence = fields.Integer(
        string='Sequence',
        default=10,
        help='Display order of values'
    )

    is_within_tolerance = fields.Boolean(
        string='Within Tolerance',
        compute='_compute_is_within_tolerance',
        store=True,
        help='True if value is within tolerance range from quality.point'
    )

    @api.depends('value', 'uom_id',
                 'sample_line_id.check_id.point_id.tolerance_min',
                 'sample_line_id.check_id.point_id.tolerance_max',
                 'sample_line_id.check_id.point_id.norm_unit')
    def _compute_is_within_tolerance(self):
        for record in self:
            if not record.sample_line_id or not record.sample_line_id.check_id:
                record.is_within_tolerance = True
                continue

            point = record.sample_line_id.check_id.point_id

            if not point.tolerance_min and not point.tolerance_max:
                record.is_within_tolerance = True
                continue

            tolerance_min = point.tolerance_min or 0
            tolerance_max = point.tolerance_max or 0
            value_to_check = record.value

            if record.uom_id and point.norm_unit:
                norm_uom = self.env['uom.uom'].search([('name', '=', point.norm_unit)], limit=1)

                if (
                    norm_uom
                    and norm_uom != record.uom_id
                    and norm_uom._has_common_reference(record.uom_id)
                ):
                    # Same reference UoM chain (Odoo 19+); safe for _compute_quantity
                    # Convert tolerance values from norm_unit to record's uom_id
                    tolerance_min = norm_uom._compute_quantity(
                        tolerance_min, record.uom_id
                    )
                    tolerance_max = norm_uom._compute_quantity(
                        tolerance_max, record.uom_id
                    )

            if tolerance_min and value_to_check < tolerance_min:
                record.is_within_tolerance = False
            elif tolerance_max and value_to_check > tolerance_max:
                record.is_within_tolerance = False
            else:
                record.is_within_tolerance = True

    def name_get(self):
        result = []
        for record in self:
            if record.uom_id:
                name = f"{record.value} {record.uom_id.name}"
            else:
                name = f"{record.value}"
            result.append((record.id, name))
        return result
