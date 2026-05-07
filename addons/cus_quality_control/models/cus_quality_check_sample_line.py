from odoo import fields, models


class QualityCheckSampleLine(models.Model):
    _name = 'cus.quality.check.sample.line'

    sample_id = fields.Many2one(
        'cus.quality.check.sample',
        string='Sample',
        required=True,
        ondelete='cascade',
        index=True,
        help='Link to the sample header'
    )

    check_id = fields.Many2one(
        'quality.check',
        string='Quality Check',
        required=True,
        ondelete='cascade',
        index=True,
        help='Link to quality check (defines the parameter)'
    )

    value_ids = fields.One2many(
        'cus.quality.check.sample.line.value',
        'sample_line_id',
        string='Measured Values',
        help='Multiple measured values for this parameter in this sample'
    )

    _sql_constraints = [
        ('sample_check_uniq',
         'unique(sample_id, check_id)',
         'Each parameter can only have one value per sample!')
    ]

    def name_get(self):
        """Display name: Sample Name - Parameter: Values"""
        result = []
        for record in self:
            sample_name = record.sample_id.name or f"Sample #{record.sample_id.sample_number}"
            param_name = record.check_id.point_id.title if record.check_id and record.check_id.point_id else 'Parameter'  # noqa
            values_str = ', '.join(
                [f"{v.value} {v.uom_id.name}" for v in record.value_ids.sorted('sequence')]
            ) or '-'
            name = f"{sample_name} - {param_name}: {values_str}"
            result.append((record.id, name))
        return result
