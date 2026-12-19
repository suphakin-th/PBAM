import React, { useEffect, useMemo, useState, useCallback, useRef } from 'react'
import {
  Card, Tabs, Statistic, Row, Col, Table, InputNumber, Form, Button,
  Typography, Space, Tag, Alert, Progress, Select, Modal, Input, Segmented,
  Descriptions, Divider, Empty, Spin, Popconfirm, Switch, Collapse, message,
} from 'antd'
import {
  FundOutlined, AimOutlined,
  PlusOutlined, DeleteOutlined, EditOutlined, SyncOutlined, BankOutlined,
  DollarOutlined, SettingOutlined, BarChartOutlined, SearchOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons'
import { Column, Pie } from '@ant-design/plots'

import { usePlannerStore } from '@/application/stores/plannerStore'
import { plannerApi } from '@/infrastructure/api/planner'
import { simulate, calcTax, calcTaxOptimization, fmt, fmtM } from '@/application/planner/simulation'
import { STOCK_PRESETS, ETF_PRESETS, REIT_PRESETS } from '@/application/planner/stockPresets'
import type { LifePlan, InvestmentAsset, Goal, PlanDetail, SimulationRow } from '@/domain/planner'

const { Title, Text } = Typography

/** Debounced InputNumber — keeps local state while typing, only calls onCommit after 800ms idle. */
const DebouncedNumber: React.FC<{
  value: number; onCommit: (v: number) => void
  step?: number; suffix?: string; min?: number; max?: number; style?: React.CSSProperties
}> = ({ value, onCommit, step, suffix, min, max, style }) => {
  const [local, setLocal] = useState(value)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Sync from parent when value prop changes (e.g. after API response)
  useEffect(() => { setLocal(value) }, [value])

  const handleChange = (v: number | null) => {
    if (v === null) return
    setLocal(v)
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => onCommit(v), 800)
  }

  // Commit immediately on blur so nothing is lost
  const handleBlur = () => {
    if (timerRef.current) clearTimeout(timerRef.current)
    if (local !== value) onCommit(local)
  }

  return (
    <InputNumber
      value={local}
      onChange={handleChange}
      onBlur={handleBlur}
      step={step}
      suffix={suffix}
      min={min}
      max={max}
      style={style ?? { width: '100%' }}
    />
  )
}

const Planner: React.FC = () => {
  const { plans, activePlan, analysis, isLoading, fetchPlans, fetchPlanDetail, fetchAnalysis } = usePlannerStore()
  const [creating, setCreating] = useState(false)
  const [createForm] = Form.useForm()

  useEffect(() => { fetchPlans() }, [fetchPlans])

  // Auto-load first plan
  useEffect(() => {
    if (plans.length > 0 && !activePlan) {
      fetchPlanDetail(plans[0].id)
    }
  }, [plans, activePlan, fetchPlanDetail])

  const handleCreatePlan = async (values: Record<string, unknown>) => {
    try {
      await plannerApi.createPlan(values)
      message.success('Plan created!')
      setCreating(false)
      createForm.resetFields()
      fetchPlans()
    } catch {
      message.error('Failed to create plan')
    }
  }

  if (isLoading && !activePlan) {
    return <div style={{ padding: 40, textAlign: 'center' }}><Spin size="large" /></div>
  }

  if (!activePlan && plans.length === 0) {
    return (
      <div style={{ padding: 24 }}>
        <Empty description="No life plans yet">
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreating(true)}>
            Create Your First Plan
          </Button>
        </Empty>
        <CreatePlanModal open={creating} onClose={() => setCreating(false)} form={createForm} onFinish={handleCreatePlan} />
      </div>
    )
  }

  return (
    <div style={{ padding: 24 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <Space>
          <FundOutlined style={{ fontSize: 24, color: '#1677ff' }} />
          <Title level={4} style={{ margin: 0 }}>Life Planner</Title>
          {plans.length > 1 && (
            <Select
              value={activePlan?.plan.id}
              onChange={(id) => fetchPlanDetail(id)}
              options={plans.map((p) => ({ label: p.name, value: p.id }))}
              style={{ width: 200 }}
            />
          )}
        </Space>
        <Button icon={<PlusOutlined />} onClick={() => setCreating(true)}>New Plan</Button>
      </div>

      {activePlan && <PlanView detail={activePlan} onRefresh={() => fetchPlanDetail(activePlan.plan.id)} fetchAnalysis={fetchAnalysis} analysis={analysis} />}
      <CreatePlanModal open={creating} onClose={() => setCreating(false)} form={createForm} onFinish={handleCreatePlan} />
    </div>
  )
}

// ── Plan View with Tabs ──────────────────────────────────────────────────────

interface PlanViewProps {
  detail: PlanDetail
  onRefresh: () => void
  fetchAnalysis: (planId: string, months?: number) => Promise<void>
  analysis: ReturnType<typeof usePlannerStore.getState>['analysis']
}

const PlanView: React.FC<PlanViewProps> = ({ detail, onRefresh, fetchAnalysis, analysis }) => {
  const { plan, assets, goals } = detail

  const tax = useMemo(() => calcTax(plan, assets), [plan, assets])
  const sim = useMemo(() => simulate(plan, assets), [plan, assets])
  const workEnd = sim.find((d) => d.age === plan.retire_age)
  const last = sim[sim.length - 1]
  const noMoney = sim.find((d) => d.phase === 'retire' && d.totalWealth <= 0)

  /** Safely coerce API values (may be Decimal strings, null, undefined) to number. */
  const n = (v: unknown): number => { const x = Number(v); return Number.isFinite(x) ? x : 0 }
  const pvdMo = n(plan.gross_salary) * (n(plan.pvd_rate) / 100)
  const taxMo = Math.round(tax.tax / 12)
  const totalAssetCostMo = assets.reduce((s, a) => s + (n(a.dca_amount_per_month) > 0 ? n(a.dca_amount_per_month) : n(a.dca_shares_per_month) * n(a.current_price)), 0)
  const commitMo = n(plan.rmf_per_month) + n(plan.ssf_per_month) + n(plan.general_save_per_month) + totalAssetCostMo + Math.round(n(plan.insurance_yearly) / 12)
  // If employer deducts tax, tax is already part of gross (no need to subtract again)
  const netSal = plan.employer_deducts_tax
    ? n(plan.gross_salary) - pvdMo - n(plan.social_security_monthly)
    : n(plan.gross_salary) - pvdMo - n(plan.social_security_monthly) - taxMo
  const freeMo = netSal + n(plan.side_income_monthly) - commitMo

  const tabItems = [
    {
      key: 'overview',
      label: <><BarChartOutlined /> Overview</>,
      children: <OverviewTab plan={plan} tax={tax} sim={sim} workEnd={workEnd} noMoney={noMoney} freeMo={freeMo} netSal={netSal} pvdMo={pvdMo} taxMo={taxMo} commitMo={commitMo} assets={assets} />,
    },
    {
      key: 'investments',
      label: <><FundOutlined /> Investments</>,
      children: <InvestmentsTab plan={plan} assets={assets} onRefresh={onRefresh} />,
    },
    {
      key: 'goals',
      label: <><AimOutlined /> Goals</>,
      children: <GoalsTab plan={plan} goals={goals} onRefresh={onRefresh} />,
    },
    {
      key: 'tax',
      label: <><DollarOutlined /> Tax</>,
      children: <TaxTab plan={plan} assets={assets} tax={tax} onRefresh={onRefresh} />,
    },
    {
      key: 'timeline',
      label: <><BankOutlined /> Timeline</>,
      children: <TimelineTab plan={plan} sim={sim} workEnd={workEnd} noMoney={noMoney} last={last} />,
    },
    {
      key: 'analysis',
      label: <><ThunderboltOutlined /> Analysis</>,
      children: <AnalysisTab plan={plan} analysis={analysis} fetchAnalysis={fetchAnalysis} />,
    },
    {
      key: 'settings',
      label: <><SettingOutlined /> Settings</>,
      children: <SettingsTab plan={plan} onRefresh={onRefresh} />,
    },
  ]

  return <Tabs items={tabItems} />
}

// ── Overview Tab ─────────────────────────────────────────────────────────────

const OverviewTab: React.FC<{
  plan: LifePlan; tax: ReturnType<typeof calcTax>; sim: SimulationRow[]
  workEnd: SimulationRow | undefined; noMoney: SimulationRow | undefined
  freeMo: number; netSal: number; pvdMo: number; taxMo: number; commitMo: number
  assets: InvestmentAsset[]
}> = ({ plan, tax, sim, workEnd, noMoney, freeMo, netSal, pvdMo, taxMo, commitMo, assets }) => {
  const nn = (v: unknown): number => { const x = Number(v); return Number.isFinite(x) ? x : 0 }
  // Lookup map for rich tooltip — keyed by age string
  const simByAge = useMemo(() => {
    const map: Record<string, SimulationRow & { stocksVal: number }> = {}
    sim.forEach((d) => {
      const stocksVal = d.assets.reduce((s, a) => s + nn(a.value), 0)
      map[String(d.age)] = { ...d, stocksVal }
    })
    return map
  }, [sim])
  const chartData = sim.flatMap((d) => {
    const assetVal = d.assets.reduce((s, a) => s + nn(a.value), 0)
    const age = String(d.age)
    return [
      { age, category: 'PVD', value: nn(d.pvd) },
      { age, category: 'RMF+SSF', value: nn(d.rmf) + nn(d.ssf) },
      { age, category: 'Stocks', value: assetVal },
      { age, category: 'Savings', value: nn(d.generalSavings) },
    ]
  })

  return (
    <>
      <Row gutter={[16, 16]}>
        <Col xs={12} md={6}>
          <Card><Statistic title="Free Cash / Month" value={freeMo} prefix="฿" precision={0} valueStyle={{ color: freeMo >= 0 ? '#3f8600' : '#cf1322' }} /></Card>
        </Col>
        <Col xs={12} md={6}>
          <Card><Statistic title={`Wealth @ ${plan.retire_age}`} value={workEnd?.totalWealth || 0} prefix="฿" precision={0} valueStyle={{ color: '#722ed1' }} /></Card>
        </Col>
        <Col xs={12} md={6}>
          <Card><Statistic title="Money Runs Out" value={noMoney ? `Age ${noMoney.age}` : 'Never ✓'} valueStyle={{ color: noMoney ? '#cf1322' : '#3f8600' }} /></Card>
        </Col>
        <Col xs={12} md={6}>
          <Card><Statistic title="Tax / Year" value={tax.tax} prefix="฿" precision={0} suffix={<Text type="secondary" style={{ fontSize: 12 }}>{tax.effectiveRate.toFixed(1)}%</Text>} /></Card>
        </Col>
      </Row>

      {tax.dividendCredit && tax.dividendCredit.totalDividend > 0 && (
        <Alert
          type={tax.dividendCredit.shouldIncludeInFiling ? 'info' : 'warning'}
          showIcon
          style={{ marginTop: 16 }}
          message={
            tax.dividendCredit.shouldIncludeInFiling
              ? `เครดิตภาษีเงินปันผล: You have ฿${fmt(tax.dividendCredit.totalDividend)}/yr in dividends. Include in annual filing to save ฿${fmt(tax.dividendCredit.netBenefit)}/yr.`
              : `เครดิตภาษีเงินปันผล: You have ฿${fmt(tax.dividendCredit.totalDividend)}/yr in dividends. At your tax bracket, keep the 10% withholding as final tax.`
          }
          description={
            tax.dividendCredit.shouldIncludeInFiling
              ? 'Your effective tax rate is lower than 10% — you can claim back the withholding tax + corporate tax credit by including dividends in your annual filing. See Tax tab for details.'
              : 'Your marginal tax rate exceeds the withholding rate. Filing dividends would increase your tax. See Tax tab for details.'
          }
        />
      )}

      <Card title="Wealth Timeline" style={{ marginTop: 16 }}>
        <Column
          data={chartData}
          stack
          xField="age"
          yField="value"
          colorField="category"
          height={280}
          scale={{ color: { range: ['#1677ff', '#722ed1', '#fa8c16', '#52c41a'] } }}
          axis={{
            x: { label: { autoRotate: false, style: { fontSize: 10 } } },
            y: { labelFormatter: (v: number) => `฿${fmtM(v)}` },
          }}
          legend={{ color: { position: 'top' } }}
          interaction={{
            tooltip: {
              shared: true,
              render: (_event: unknown, tooltipData: { items: Array<Record<string, unknown>>; title: unknown }) => {
                const { items, title } = tooltipData || {}
                if (!items?.length) return ''
                const age = String(title ?? '')
                const row = simByAge[age]
                if (!row) return ''

                const phase = row.phase === 'work' ? 'Working' : 'Retired'
                const breakdown = [
                  { label: 'PVD', value: nn(row.pvd), color: '#1677ff' },
                  { label: 'RMF+SSF', value: nn(row.rmf) + nn(row.ssf), color: '#722ed1' },
                  { label: 'Stocks', value: row.stocksVal, color: '#fa8c16' },
                  { label: 'Savings', value: nn(row.generalSavings), color: '#52c41a' },
                ]
                const rows = breakdown.map((b) =>
                  `<div style="display:flex;justify-content:space-between;gap:24px">
                    <span style="display:flex;align-items:center;gap:6px">
                      <span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${b.color}"></span>
                      ${b.label}
                    </span>
                    <b>฿${fmtM(b.value)}</b>
                  </div>`
                ).join('')

                const footer = row.phase === 'work'
                  ? `<div style="display:flex;justify-content:space-between"><span>Free/Mo</span><b>฿${fmt(nn(row.freeMonthly))}</b></div>`
                  : `<div style="display:flex;justify-content:space-between"><span>Spend/Mo</span><b>฿${fmt(nn(row.retireSpendMonthly))}</b></div>`

                return `<div style="padding:8px 12px;font-size:12px;line-height:1.8">
                  <div style="font-weight:700;margin-bottom:4px">Age ${age} · ${phase}</div>
                  <div style="display:flex;justify-content:space-between;border-bottom:1px solid #eee;padding-bottom:4px;margin-bottom:4px">
                    <span>Total</span><b style="color:#722ed1">฿${fmtM(nn(row.totalWealth))}</b>
                  </div>
                  ${rows}
                  <div style="margin-top:4px;border-top:1px solid #eee;padding-top:4px">${footer}</div>
                </div>`
              },
            },
          }}
        />
      </Card>

      <Card title="Monthly Cash Flow" style={{ marginTop: 16 }}>
        <Descriptions column={1} size="small" bordered>
          <Descriptions.Item label="Gross Salary">฿{fmt(plan.gross_salary)}</Descriptions.Item>
          <Descriptions.Item label={`PVD ${plan.pvd_rate}%`}>-฿{fmt(pvdMo)}</Descriptions.Item>
          <Descriptions.Item label="Social Security">-฿{fmt(plan.social_security_monthly)}</Descriptions.Item>
          <Descriptions.Item label={plan.employer_deducts_tax ? 'Tax (deducted by employer)' : 'Tax (est.)'}>{plan.employer_deducts_tax ? <Text type="secondary">Included in gross</Text> : <>-฿{fmt(taxMo)}</>}</Descriptions.Item>
          <Descriptions.Item label="Net Salary"><Text strong>฿{fmt(netSal)}</Text></Descriptions.Item>
          <Descriptions.Item label="Side Income"><Text type="success">+฿{fmt(plan.side_income_monthly)}</Text></Descriptions.Item>
          {assets.map((a) => (
            <Descriptions.Item key={a.id} label={`${a.symbol} DCA${a.dca_amount_per_month > 0 ? '' : ` (${a.dca_shares_per_month} shares)`}`}>
              -฿{fmt(a.dca_amount_per_month > 0 ? a.dca_amount_per_month : a.dca_shares_per_month * a.current_price)}
            </Descriptions.Item>
          ))}
          <Descriptions.Item label="RMF">-฿{fmt(plan.rmf_per_month)}</Descriptions.Item>
          <Descriptions.Item label="SSF">-฿{fmt(plan.ssf_per_month)}</Descriptions.Item>
          <Descriptions.Item label="General Savings">-฿{fmt(plan.general_save_per_month)}</Descriptions.Item>
          <Descriptions.Item label="Insurance">-฿{fmt(Math.round(plan.insurance_yearly / 12))}</Descriptions.Item>
          <Descriptions.Item label="Total Committed">฿{fmt(commitMo)}</Descriptions.Item>
          <Descriptions.Item label="FREE CASH"><Text strong style={{ color: freeMo >= 0 ? '#3f8600' : '#cf1322', fontSize: 16 }}>฿{fmt(freeMo)}</Text></Descriptions.Item>
        </Descriptions>
        {freeMo < 0 && <Alert type="error" message={`Over budget by ฿${fmt(Math.abs(freeMo))}/mo — reduce investments or increase income`} style={{ marginTop: 12 }} />}
      </Card>
    </>
  )
}

// ── Investments Tab ──────────────────────────────────────────────────────────

const InvestmentsTab: React.FC<{ plan: LifePlan; assets: InvestmentAsset[]; onRefresh: () => void }> = ({ plan, assets, onRefresh }) => {
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<InvestmentAsset | null>(null)
  const [addForm] = Form.useForm()
  const [editForm] = Form.useForm()
  const { fetchMarketPrices } = usePlannerStore()
  const [fetching, setFetching] = useState(false)
  const [lookingUp, setLookingUp] = useState(false)

  const handleLookupSymbol = async () => {
    const symbol = addForm.getFieldValue('symbol')
    if (!symbol) { message.warning('Enter a symbol first'); return }
    setLookingUp(true)
    try {
      const { data: result } = await plannerApi.lookupSymbol(symbol.toUpperCase())
      if (result) {
        addForm.setFieldsValue({
          name: result.name,
          current_price: result.price,
          dividend_per_share: result.dividend_per_share ?? 0,
        })
        message.success(`Found: ${result.name} — ฿${result.price}`)
      } else {
        message.warning(`Symbol "${symbol}" not found on Yahoo Finance`)
      }
    } catch {
      message.error('Lookup failed')
    } finally {
      setLookingUp(false)
    }
  }

  const handleAdd = async (values: Record<string, unknown>) => {
    try {
      await plannerApi.createAsset(plan.id, values)
      message.success('Asset added!')
      setAdding(false)
      addForm.resetFields()
      onRefresh()
    } catch {
      message.error('Failed to add asset')
    }
  }

  const handleDelete = async (assetId: string) => {
    await plannerApi.deleteAsset(plan.id, assetId)
    message.success('Asset removed')
    onRefresh()
  }

  const handleUpdate = async (assetId: string, field: string, value: unknown) => {
    await plannerApi.updateAsset(plan.id, assetId, { [field]: value })
    onRefresh()
  }

  const openEdit = (asset: InvestmentAsset) => {
    setEditing(asset)
    editForm.setFieldsValue({
      symbol: asset.symbol,
      name: asset.name,
      asset_type: asset.asset_type,
      current_price: asset.current_price,
      dividend_per_share: asset.dividend_per_share,
      current_shares: asset.current_shares,
      dca_shares_per_month: asset.dca_shares_per_month,
      dca_amount_per_month: asset.dca_amount_per_month,
      price_growth_pct: asset.price_growth_pct,
      dividend_growth_pct: asset.dividend_growth_pct,
      drip_enabled: asset.drip_enabled,
    })
  }

  const handleEdit = async (values: Record<string, unknown>) => {
    if (!editing) return
    try {
      await plannerApi.updateAsset(plan.id, editing.id, values)
      message.success('Asset updated!')
      setEditing(null)
      onRefresh()
    } catch {
      message.error('Failed to update asset')
    }
  }

  const handleFetchPrices = async () => {
    setFetching(true)
    try {
      const symbols = assets.map((a) => a.symbol)
      if (symbols.length === 0) { message.info('No assets to fetch prices for'); return }
      const prices = await fetchMarketPrices(symbols, 'yfinance', '')
      // Update asset prices
      for (const p of prices) {
        const asset = assets.find((a) => a.symbol === p.symbol)
        if (asset) {
          await plannerApi.updateAsset(plan.id, asset.id, {
            current_price: p.price,
            ...(p.dividend_per_share != null && { dividend_per_share: p.dividend_per_share }),
          })
        }
      }
      message.success(`Updated ${prices.length} prices`)
      onRefresh()
    } catch {
      message.error('Failed to fetch prices')
    } finally {
      setFetching(false)
    }
  }

  const handlePresetClick = (preset: typeof STOCK_PRESETS[0]) => {
    addForm.setFieldsValue({
      symbol: preset.symbol,
      name: preset.name,
      current_price: preset.price,
      dividend_per_share: preset.dividend,
    })
  }

  // Auto-detect type when user types a known symbol
  const SYMBOL_MAP = new Map<string, { type: string; preset: typeof STOCK_PRESETS[0] }>()
  STOCK_PRESETS.forEach((p) => SYMBOL_MAP.set(p.symbol.toUpperCase(), { type: 'stock', preset: p }))
  ETF_PRESETS.forEach((p) => SYMBOL_MAP.set(p.symbol.toUpperCase(), { type: 'etf', preset: p }))
  REIT_PRESETS.forEach((p) => SYMBOL_MAP.set(p.symbol.toUpperCase(), { type: 'reit', preset: p }))

  const handleSymbolChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const sym = e.target.value.toUpperCase()
    const match = SYMBOL_MAP.get(sym)
    if (match) {
      addForm.setFieldsValue({
        asset_type: match.type,
        name: match.preset.name,
        current_price: match.preset.price,
        dividend_per_share: match.preset.dividend,
      })
    }
  }

  const columns = [
    { title: 'Symbol', dataIndex: 'symbol', key: 'symbol', render: (v: string) => <Tag color="blue">{v}</Tag> },
    { title: 'Name', dataIndex: 'name', key: 'name' },
    { title: 'Price', dataIndex: 'current_price', key: 'price', render: (v: number) => `฿${fmt(v)}` },
    { title: 'Div/Share', dataIndex: 'dividend_per_share', key: 'div', render: (v: number, r: InvestmentAsset) => (
      <span>฿{v} <Text type="secondary">({r.current_price > 0 ? ((v / r.current_price) * 100).toFixed(1) : 0}%)</Text></span>
    )},
    { title: 'Shares', dataIndex: 'current_shares', key: 'shares', render: (v: number) => fmt(v) },
    { title: 'DCA/mo', dataIndex: 'dca_shares_per_month', key: 'dca', render: (v: number, r: InvestmentAsset) => (
      <span>{v} shares <Text type="secondary">(฿{fmt(v * r.current_price)})</Text></span>
    )},
    { title: 'DRIP', dataIndex: 'drip_enabled', key: 'drip', render: (v: boolean, r: InvestmentAsset) => (
      <Switch size="small" checked={v} onChange={(checked) => handleUpdate(r.id, 'drip_enabled', checked)} />
    )},
    { title: 'Value', key: 'value', render: (_: unknown, r: InvestmentAsset) => <Text strong>฿{fmt(r.current_shares * r.current_price)}</Text> },
    { title: '', key: 'action', render: (_: unknown, r: InvestmentAsset) => (
      <Space size={0}>
        <Button type="text" icon={<EditOutlined />} size="small" onClick={() => openEdit(r)} />
        <Popconfirm title="Remove this asset?" onConfirm={() => handleDelete(r.id)}>
          <Button type="text" danger icon={<DeleteOutlined />} size="small" />
        </Popconfirm>
      </Space>
    )},
  ]

  return (
    <>
      <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        <Button type="primary" icon={<PlusOutlined />} onClick={() => setAdding(true)}>Add Stock/Fund</Button>
        <Button icon={<SyncOutlined spin={fetching} />} onClick={handleFetchPrices} loading={fetching}>Fetch Prices</Button>
      </div>

      <Table dataSource={assets} columns={columns} rowKey="id" pagination={false} size="small" />

      <Modal title="Add Investment Asset" open={adding} onCancel={() => setAdding(false)} onOk={() => addForm.submit()} okText="Add">
        <div style={{ marginBottom: 12 }}>
          <Text type="secondary">Stocks: </Text>
          {STOCK_PRESETS.slice(0, 5).map((p) => (
            <Tag key={p.symbol} color="geekblue" style={{ cursor: 'pointer' }} onClick={() => { addForm.setFieldsValue({ asset_type: 'stock' }); handlePresetClick(p) }}>{p.symbol}</Tag>
          ))}
          <br style={{ marginBottom: 4 }} />
          <Text type="secondary">ETFs: </Text>
          {ETF_PRESETS.slice(0, 4).map((p) => (
            <Tag key={p.symbol} color="green" style={{ cursor: 'pointer' }} onClick={() => { addForm.setFieldsValue({ asset_type: 'etf' }); handlePresetClick(p) }}>{p.symbol}</Tag>
          ))}
          <Text type="secondary">REITs: </Text>
          {REIT_PRESETS.slice(0, 3).map((p) => (
            <Tag key={p.symbol} color="orange" style={{ cursor: 'pointer' }} onClick={() => { addForm.setFieldsValue({ asset_type: 'reit' }); handlePresetClick(p) }}>{p.symbol}</Tag>
          ))}
        </div>
        <Form form={addForm} layout="vertical" onFinish={handleAdd} initialValues={{ exchange: 'SET', asset_type: 'stock', dca_shares_per_month: 0, current_shares: 0, drip_enabled: true, price_growth_pct: 5, dividend_growth_pct: 3 }}>
          <Row gutter={12}>
            <Col span={8}><Form.Item name="symbol" label="Symbol" rules={[{ required: true }]}><Input.Search onChange={handleSymbolChange} onSearch={handleLookupSymbol} loading={lookingUp} enterButton={<SearchOutlined />} /></Form.Item></Col>
            <Col span={8}><Form.Item name="name" label="Name" rules={[{ required: true }]}><Input /></Form.Item></Col>
            <Col span={8}><Form.Item name="asset_type" label="Type"><Select options={[
                  { label: 'Stock', value: 'stock' }, { label: 'ETF', value: 'etf' },
                  { label: 'RMF', value: 'rmf' }, { label: 'SSF', value: 'ssf' }, { label: 'LTF', value: 'ltf' },
                  { label: 'Bond', value: 'bond' }, { label: 'Gold', value: 'gold' },
                  { label: 'REIT', value: 'reit' }, { label: 'Crypto', value: 'crypto' },
                ]} /></Form.Item></Col>
          </Row>
          <Row gutter={12}>
            <Col span={8}><Form.Item name="current_price" label="Price (฿)"><InputNumber style={{ width: '100%' }} /></Form.Item></Col>
            <Col span={8}><Form.Item name="dividend_per_share" label="Dividend/Share"><InputNumber style={{ width: '100%' }} /></Form.Item></Col>
            <Col span={8}><Form.Item name="current_shares" label="Current Shares"><InputNumber style={{ width: '100%' }} /></Form.Item></Col>
          </Row>
          <Row gutter={12}>
            <Col span={8}><Form.Item name="dca_shares_per_month" label="DCA Shares/Month"><InputNumber style={{ width: '100%' }} /></Form.Item></Col>
            <Col span={8}><Form.Item name="price_growth_pct" label="Price Growth %"><InputNumber style={{ width: '100%' }} /></Form.Item></Col>
            <Col span={8}><Form.Item name="dividend_growth_pct" label="Div Growth %"><InputNumber style={{ width: '100%' }} /></Form.Item></Col>
          </Row>
          <Form.Item name="drip_enabled" label="Reinvest Dividends (DRIP)" valuePropName="checked"><Switch /></Form.Item>
        </Form>
      </Modal>

      <Modal title={`Edit ${editing?.symbol || 'Asset'}`} open={!!editing} onCancel={() => setEditing(null)} onOk={() => editForm.submit()} okText="Save">
        <Form form={editForm} layout="vertical" onFinish={handleEdit}>
          <Row gutter={12}>
            <Col span={8}><Form.Item name="symbol" label="Symbol" rules={[{ required: true }]}><Input /></Form.Item></Col>
            <Col span={8}><Form.Item name="name" label="Name" rules={[{ required: true }]}><Input /></Form.Item></Col>
            <Col span={8}><Form.Item name="asset_type" label="Type"><Select options={[
                  { label: 'Stock', value: 'stock' }, { label: 'ETF', value: 'etf' },
                  { label: 'RMF', value: 'rmf' }, { label: 'SSF', value: 'ssf' }, { label: 'LTF', value: 'ltf' },
                  { label: 'Bond', value: 'bond' }, { label: 'Gold', value: 'gold' },
                  { label: 'REIT', value: 'reit' }, { label: 'Crypto', value: 'crypto' },
                ]} /></Form.Item></Col>
          </Row>
          <Row gutter={12}>
            <Col span={8}><Form.Item name="current_price" label="Price (฿)"><InputNumber style={{ width: '100%' }} /></Form.Item></Col>
            <Col span={8}><Form.Item name="dividend_per_share" label="Dividend/Share"><InputNumber style={{ width: '100%' }} /></Form.Item></Col>
            <Col span={8}><Form.Item name="current_shares" label="Current Shares"><InputNumber style={{ width: '100%' }} /></Form.Item></Col>
          </Row>
          <Row gutter={12}>
            <Col span={8}><Form.Item name="dca_shares_per_month" label="DCA Shares/Month"><InputNumber style={{ width: '100%' }} /></Form.Item></Col>
            <Col span={8}><Form.Item name="dca_amount_per_month" label="DCA Amount/Month"><InputNumber style={{ width: '100%' }} /></Form.Item></Col>
          </Row>
          <Row gutter={12}>
            <Col span={8}><Form.Item name="price_growth_pct" label="Price Growth %"><InputNumber style={{ width: '100%' }} /></Form.Item></Col>
            <Col span={8}><Form.Item name="dividend_growth_pct" label="Div Growth %"><InputNumber style={{ width: '100%' }} /></Form.Item></Col>
          </Row>
          <Form.Item name="drip_enabled" label="Reinvest Dividends (DRIP)" valuePropName="checked"><Switch /></Form.Item>
        </Form>
      </Modal>
    </>
  )
}

// ── Goals Tab ────────────────────────────────────────────────────────────────

const GoalsTab: React.FC<{ plan: LifePlan; goals: Goal[]; onRefresh: () => void }> = ({ plan, goals, onRefresh }) => {
  const [adding, setAdding] = useState(false)
  const [addForm] = Form.useForm()

  const handleAdd = async (values: Record<string, unknown>) => {
    try {
      await plannerApi.createGoal(plan.id, values)
      message.success('Goal added!')
      setAdding(false)
      addForm.resetFields()
      onRefresh()
    } catch {
      message.error('Failed to add goal')
    }
  }

  const handleDelete = async (goalId: string) => {
    await plannerApi.deleteGoal(plan.id, goalId)
    message.success('Goal removed')
    onRefresh()
  }

  const GOAL_ICONS: Record<string, string> = { house: '🏠', car: '🚗', education: '📚', travel: '✈️', emergency: '🏥', custom: '🎯' }

  return (
    <>
      <Button type="primary" icon={<PlusOutlined />} onClick={() => setAdding(true)} style={{ marginBottom: 16 }}>Add Goal</Button>

      <Row gutter={[16, 16]}>
        {goals.map((g) => {
          const yearsToGoal = Math.max(1, g.target_age - plan.current_age)
          const downPayment = g.target_amount * g.down_payment_pct / 100
          const monthlySave = Math.round(downPayment / (yearsToGoal * 12))
          const progressPct = Math.min(100, (plan.current_age / g.target_age) * 100)

          return (
            <Col xs={24} md={12} key={g.id}>
              <Card
                title={<span>{GOAL_ICONS[g.goal_type] || '🎯'} {g.name}</span>}
                extra={<Popconfirm title="Delete?" onConfirm={() => handleDelete(g.id)}><Button type="text" danger icon={<DeleteOutlined />} size="small" /></Popconfirm>}
              >
                <Statistic title="Target Amount" value={g.target_amount} prefix="฿" precision={0} />
                {g.down_payment_pct < 100 ? (
                  <div style={{ marginTop: 8 }}>
                    <Text type="secondary">Down Payment ({g.down_payment_pct}%): </Text>
                    <Text strong>฿{fmt(downPayment)}</Text>
                    <br />
                    <Text type="secondary">Loan: </Text>
                    <Text>฿{fmt(g.target_amount - downPayment)}</Text>
                  </div>
                ) : (
                  <div style={{ marginTop: 8 }}>
                    <Text type="secondary">Save full amount</Text>
                  </div>
                )}
                <Divider style={{ margin: '12px 0' }} />
                <Text type="secondary">Save ฿{fmt(monthlySave)}/month for {yearsToGoal} years (by age {g.target_age})</Text>
                <Progress percent={Math.round(progressPct)} size="small" style={{ marginTop: 8 }} />
              </Card>
            </Col>
          )
        })}
      </Row>

      {goals.length === 0 && <Empty description="No goals yet. Add a house, car, or other goal!" />}

      <Modal title="Add Goal" open={adding} onCancel={() => setAdding(false)} onOk={() => addForm.submit()} okText="Add">
        <Form form={addForm} layout="vertical" onFinish={handleAdd} initialValues={{ goal_type: 'house', down_payment_pct: 20 }}>
          <Form.Item name="goal_type" label="Type">
            <Select onChange={(v) => {
              if (v !== 'house' && v !== 'car') addForm.setFieldsValue({ down_payment_pct: 100 })
              else addForm.setFieldsValue({ down_payment_pct: 20 })
            }} options={[
              { label: '🏠 House', value: 'house' }, { label: '🚗 Car', value: 'car' },
              { label: '📚 Education', value: 'education' }, { label: '✈️ Travel', value: 'travel' },
              { label: '🏥 Emergency', value: 'emergency' }, { label: '🎯 Custom', value: 'custom' },
            ]} />
          </Form.Item>
          <Form.Item name="name" label="Goal Name" rules={[{ required: true }]}><Input placeholder="e.g. First home" /></Form.Item>
          <Row gutter={12}>
            <Col span={8}><Form.Item name="target_amount" label="Amount (฿)" rules={[{ required: true }]}><InputNumber style={{ width: '100%' }} /></Form.Item></Col>
            <Col span={8}><Form.Item name="target_age" label="By Age" rules={[{ required: true }]}><InputNumber style={{ width: '100%' }} /></Form.Item></Col>
            <Form.Item noStyle shouldUpdate={(prev: Record<string, unknown>, cur: Record<string, unknown>) => prev.goal_type !== cur.goal_type}>
              {({ getFieldValue }: { getFieldValue: (name: string) => string }) => {
                const type = getFieldValue('goal_type')
                return (type === 'house' || type === 'car') ? (
                  <Col span={8}><Form.Item name="down_payment_pct" label="Down Payment %"><InputNumber style={{ width: '100%' }} min={0} max={100} /></Form.Item></Col>
                ) : null
              }}
            </Form.Item>
          </Row>
          <Form.Item name="notes" label="Notes"><Input.TextArea rows={2} /></Form.Item>
        </Form>
      </Modal>
    </>
  )
}

// ── Tax Tab ──────────────────────────────────────────────────────────────────

const TaxTab: React.FC<{ plan: LifePlan; assets: InvestmentAsset[]; tax: ReturnType<typeof calcTax>; onRefresh: () => void }> = ({ plan, assets, tax, onRefresh }) => {
  const [showOpt, setShowOpt] = useState(false)
  const taxOpt = useMemo(() => calcTaxOptimization(plan, assets), [plan, assets])
  const { suggestions, yearPlan } = taxOpt
  const totalPossibleSavings = Math.round(suggestions.reduce((s, sg) => s + sg.taxSavings, 0))

  const handleUpdate = async (field: string, value: unknown) => {
    await plannerApi.updatePlan(plan.id, { [field]: value })
    onRefresh()
  }

  const bracketCols = [
    { title: 'Bracket', dataIndex: 'range', key: 'range' },
    { title: 'Rate', dataIndex: 'rate', key: 'rate', render: (v: number) => v === 0 ? <Tag color="green">Exempt</Tag> : `${(v * 100).toFixed(0)}%` },
    { title: 'Taxable', dataIndex: 'taxable', key: 'taxable', render: (v: number) => `฿${fmt(v)}` },
    { title: 'Tax', dataIndex: 'tax', key: 'tax', render: (v: number) => <Text type={v > 0 ? 'danger' : 'secondary'}>฿{fmt(v)}</Text> },
  ]

  const isTH = (plan.tax_country || 'TH') === 'TH'

  return (
    <>
      <Row gutter={[16, 16]}>
        <Col span={6}><Card><Statistic title="Tax / Year" value={tax.tax} prefix="฿" valueStyle={{ color: '#faad14' }} /></Card></Col>
        <Col span={6}><Card><Statistic title="Effective Rate" value={tax.effectiveRate} suffix="%" precision={1} /></Card></Col>
        <Col span={6}><Card><Statistic title="Total Deductions" value={tax.deductions} prefix="฿" valueStyle={{ color: '#52c41a' }} /></Card></Col>
        <Col span={6}><Card><Statistic title="Net Taxable" value={tax.netTaxable} prefix="฿" /></Card></Col>
      </Row>

      {suggestions.length > 0 && (
        <Card
          style={{ marginTop: 16, borderColor: '#52c41a' }}
          title={<><ThunderboltOutlined style={{ color: '#52c41a' }} /> Tax Optimization — ลดภาษีได้อีก ฿{fmt(totalPossibleSavings)}/ปี</>}
          extra={<Button type="primary" size="small" onClick={() => setShowOpt(true)}>ดูรายละเอียด</Button>}
        >
          <Text type="secondary">
            คุณยังมีสิทธิลดหย่อนภาษีเหลืออีก {suggestions.length} ช่องทาง — กดดูรายละเอียดเพื่อเปรียบเทียบ
          </Text>
        </Card>
      )}

      <Modal
        title="คำแนะนำลดหย่อนภาษี (Tax Optimization)"
        open={showOpt}
        onCancel={() => setShowOpt(false)}
        footer={null}
        width={900}
      >
        {/* Budget + tax summary banner */}
        <Card size="small" style={{ marginBottom: 16, background: '#fffbe6' }}>
          <Row gutter={16}>
            <Col span={6}>
              <Statistic title="เงินเหลือ/เดือน" value={taxOpt.monthlyBudget} prefix="฿" precision={0} valueStyle={{ color: '#1677ff' }} />
            </Col>
            <Col span={6}>
              <Statistic title="Marginal Rate" value={(suggestions[0]?.marginalRate ?? 0) * 100} suffix="%" precision={0} valueStyle={{ color: '#faad14' }} />
            </Col>
            <Col span={6}>
              <Statistic title="ภาษีปัจจุบัน/ปี" value={Math.round(tax.tax)} prefix="฿" valueStyle={{ color: '#cf1322' }} />
            </Col>
            <Col span={6}>
              <Statistic title="ประหยัดได้ (ตามงบ)" value={taxOpt.budgetAllocatedSavings} prefix="฿" valueStyle={{ color: '#3f8600' }} />
            </Col>
          </Row>
        </Card>

        {/* Budget allocation plan */}
        <Divider orientation="left" style={{ fontSize: 14 }}>แผนจัดสรรเงินเหลือ ฿{fmt(taxOpt.monthlyBudget)}/เดือน</Divider>
        <Text type="secondary" style={{ display: 'block', marginBottom: 12, fontSize: 12 }}>
          จัดสรรตามผลตอบแทนภาษีต่อบาทสูงสุด (ROI) — เติมช่องที่คุ้มค่าที่สุดก่อน
        </Text>
        {suggestions.map((sg) => {
          const hasAlloc = sg.allocated > 0
          return (
            <Card key={sg.category} size="small" style={{ marginBottom: 8, borderColor: hasAlloc ? '#52c41a' : undefined, background: hasAlloc ? '#f6ffed' : undefined }}>
              <Row gutter={16} align="middle">
                <Col span={7}>
                  <Text strong>{sg.label}</Text>
                  <Progress
                    percent={Math.round((sg.currentUsed / sg.cap) * 100)}
                    success={{ percent: Math.round(((sg.currentUsed + sg.allocated) / sg.cap) * 100) }}
                    size="small"
                    format={() => `฿${fmt(sg.currentUsed)} / ${fmt(sg.cap)}`}
                  />
                </Col>
                <Col span={4}>
                  <Text type="secondary" style={{ fontSize: 11 }}>ว่างอยู่</Text>
                  <br />
                  <Text style={{ color: '#1677ff' }}>฿{fmt(sg.remaining)}</Text>
                </Col>
                <Col span={4}>
                  <Text type="secondary" style={{ fontSize: 11 }}>แนะนำลงทุน</Text>
                  <br />
                  <Text strong style={{ color: hasAlloc ? '#3f8600' : '#999' }}>
                    ฿{fmt(sg.allocated)}{hasAlloc && <span style={{ fontSize: 11 }}>/ปี</span>}
                  </Text>
                  {hasAlloc && <Text type="secondary" style={{ display: 'block', fontSize: 11 }}>~฿{fmt(Math.round(sg.allocated / 12))}/เดือน</Text>}
                </Col>
                <Col span={3}>
                  <Text type="secondary" style={{ fontSize: 11 }}>ภาษีลด</Text>
                  <br />
                  <Text strong style={{ color: '#3f8600' }}>฿{fmt(sg.allocatedSavings)}</Text>
                </Col>
                <Col span={3}>
                  <Text type="secondary" style={{ fontSize: 11 }}>ROI</Text>
                  <br />
                  <Text strong style={{ color: '#722ed1' }}>{Math.round(sg.effectiveSavingsRate * 100)}%</Text>
                </Col>
                <Col span={3}>
                  <Tag color={hasAlloc && sg.allocatedSavings > 10_000 ? 'green' : hasAlloc ? 'blue' : 'default'}>
                    {hasAlloc && sg.allocatedSavings > 10_000 ? 'แนะนำ' : hasAlloc ? 'คุ้มค่า' : 'เกินงบ'}
                  </Tag>
                </Col>
              </Row>
            </Card>
          )
        })}

        {/* Summary */}
        {suggestions.length > 0 && (
          <Card size="small" style={{ background: '#f6ffed', marginBottom: 16 }}>
            <Row justify="space-between" align="middle">
              <Col>
                <Text strong>สรุป: ลงทุน ฿{fmt(suggestions.reduce((s, sg) => s + sg.allocated, 0))}/ปี → ประหยัดภาษี</Text>
              </Col>
              <Col><Text strong style={{ fontSize: 18, color: '#3f8600' }}>฿{fmt(taxOpt.budgetAllocatedSavings)}/ปี</Text></Col>
            </Row>
            <Text type="secondary">
              ภาษี ฿{fmt(Math.round(tax.tax))} → ฿{fmt(Math.round(Math.max(0, tax.tax - taxOpt.budgetAllocatedSavings)))}/ปี
              {' '}({tax.effectiveRate.toFixed(1)}% → {(Math.max(0, tax.tax - taxOpt.budgetAllocatedSavings) / tax.gross * 100).toFixed(1)}%)
            </Text>
            {taxOpt.budgetAllocatedSavings < totalPossibleSavings && (
              <Text type="warning" style={{ display: 'block', marginTop: 4, fontSize: 12 }}>
                หากมีงบเพิ่มอีก ฿{fmt(Math.round((suggestions.reduce((s, sg) => s + sg.remaining, 0) - suggestions.reduce((s, sg) => s + sg.allocated, 0)) / 12))}/เดือน จะประหยัดได้ถึง ฿{fmt(totalPossibleSavings)}/ปี
              </Text>
            )}
          </Card>
        )}

        {/* Year-by-year projection with Collapse */}
        {yearPlan.length > 0 && (
          <>
            <Divider orientation="left" style={{ fontSize: 14 }}>แผนลดภาษีรายปี (ตามงบจริง)</Divider>
            <Text type="secondary" style={{ display: 'block', marginBottom: 12, fontSize: 12 }}>
              เงินเดือนเพิ่ม {Number(plan.salary_growth_pct).toFixed(1)}%/ปี — กดแต่ละปีเพื่อดูรายละเอียดรายเดือน
            </Text>

            {/* Total summary card */}
            <Card size="small" style={{ marginBottom: 8, background: '#e6f7ff' }}>
              <Row gutter={16}>
                <Col span={6}><Statistic title="รวมลงทุน" value={taxOpt.totalInvestedOverPlan} prefix="฿" precision={0} valueStyle={{ fontSize: 14 }} /></Col>
                <Col span={6}><Statistic title="รวมประหยัดภาษี" value={taxOpt.totalSavingsOverPlan} prefix="฿" precision={0} valueStyle={{ fontSize: 14, color: '#3f8600' }} /></Col>
                <Col span={6}><Statistic title="ระยะเวลา" value={yearPlan.length} suffix="ปี" valueStyle={{ fontSize: 14 }} /></Col>
                <Col span={6}><Statistic title="สะสมถึงเกษียณ" value={yearPlan[yearPlan.length - 1]?.cumulativeSaved ?? 0} prefix="฿" precision={0} valueStyle={{ fontSize: 14, color: '#722ed1' }} /></Col>
              </Row>
            </Card>

            <Collapse
              accordion
              size="small"
              defaultActiveKey={['1']}
              items={yearPlan.map((row) => {
                const monthlyAllocs = row.allocations.map((a) => ({
                  ...a,
                  monthly: Math.round(a.amount / 12),
                }))
                const totalAllocMo = monthlyAllocs.reduce((s, a) => s + a.monthly, 0)
                const remainingMo = row.budget - totalAllocMo

                return {
                  key: String(row.year),
                  label: (
                    <Row gutter={8} align="middle" style={{ width: '100%' }}>
                      <Col span={3}><Text strong>ปี {row.year}</Text> <Text type="secondary">(อายุ {row.age})</Text></Col>
                      <Col span={4}><Text type="secondary">เงินเดือน</Text> <Text>฿{fmt(row.salary)}</Text></Col>
                      <Col span={4}><Text type="secondary">งบเหลือ</Text> <Text style={{ color: '#1677ff' }}>฿{fmt(row.budget)}/ด.</Text></Col>
                      <Col span={4}><Text type="secondary">ภาษีเดิม</Text> <Text type="danger">฿{fmt(row.currentTax)}</Text></Col>
                      <Col span={4}><Text type="secondary">ภาษีใหม่</Text> <Text type="success">฿{fmt(row.optimizedTax)}</Text></Col>
                      <Col span={3}><Tag color="green">ประหยัด ฿{fmt(row.taxSaved)}</Tag></Col>
                      <Col span={2}><Text type="secondary" style={{ fontSize: 11 }}>Rate {Math.round(row.marginalRate * 100)}%</Text></Col>
                    </Row>
                  ),
                  children: (
                    <div style={{ padding: '0 8px' }}>
                      {/* Income & Expense breakdown */}
                      <Row gutter={16}>
                        <Col span={12}>
                          <Card size="small" title="รายรับ/เดือน" style={{ marginBottom: 8 }}>
                            <Descriptions column={1} size="small" colon={false}>
                              <Descriptions.Item label="เงินเดือน (หลังหัก PVD/SSC/ภาษี)">
                                <Text strong>฿{fmt(row.netIncomeMonthly)}</Text>
                              </Descriptions.Item>
                              {row.sideIncomeMonthly > 0 && (
                                <Descriptions.Item label="รายได้เสริม">
                                  <Text>฿{fmt(row.sideIncomeMonthly)}</Text>
                                </Descriptions.Item>
                              )}
                              <Descriptions.Item label="รวมรายรับสุทธิ">
                                <Text strong style={{ color: '#3f8600' }}>฿{fmt(row.netIncomeMonthly + row.sideIncomeMonthly)}</Text>
                              </Descriptions.Item>
                            </Descriptions>
                          </Card>
                        </Col>
                        <Col span={12}>
                          <Card size="small" title="ค่าใช้จ่ายประจำ/เดือน" style={{ marginBottom: 8 }}>
                            <Descriptions column={1} size="small" colon={false}>
                              {row.expenseBreakdown.map((e) => (
                                <Descriptions.Item key={e.label} label={e.label}>
                                  <Text type="danger">฿{fmt(e.amount)}</Text>
                                </Descriptions.Item>
                              ))}
                              <Descriptions.Item label="รวมค่าใช้จ่าย">
                                <Text strong type="danger">฿{fmt(row.totalExpenseMonthly)}</Text>
                              </Descriptions.Item>
                            </Descriptions>
                          </Card>
                        </Col>
                      </Row>

                      {/* Monthly allocation plan */}
                      <Card size="small" title={`แผนลงทุนลดหย่อน/เดือน — งบเหลือ ฿${fmt(row.budget)}`} style={{ marginBottom: 8, borderColor: '#52c41a' }}>
                        <Table
                          dataSource={[...Array(12)].map((_, i) => ({
                            month: i + 1,
                            monthLabel: `เดือน ${i + 1}`,
                            allocations: monthlyAllocs,
                            totalInvest: totalAllocMo,
                            remaining: remainingMo,
                          }))}
                          rowKey="month"
                          size="small"
                          pagination={false}
                          scroll={{ y: 200 }}
                          columns={[
                            { title: 'เดือน', dataIndex: 'monthLabel', key: 'mo', width: 70 },
                            ...monthlyAllocs.map((a) => ({
                              title: a.label,
                              key: a.category,
                              width: 100,
                              render: () => a.monthly > 0 ? <Text style={{ color: '#1677ff' }}>฿{fmt(a.monthly)}</Text> : <Text type="secondary">-</Text>,
                            })),
                            {
                              title: 'รวมลงทุน', key: 'total', width: 90,
                              render: () => <Text strong>฿{fmt(totalAllocMo)}</Text>,
                            },
                            {
                              title: 'เหลือ', key: 'remain', width: 90,
                              render: () => <Text style={{ color: remainingMo >= 0 ? '#3f8600' : '#cf1322' }}>฿{fmt(remainingMo)}</Text>,
                            },
                          ]}
                          summary={() => (
                            <Table.Summary.Row>
                              <Table.Summary.Cell index={0}><Text strong>รวม/ปี</Text></Table.Summary.Cell>
                              {monthlyAllocs.map((a, i) => (
                                <Table.Summary.Cell key={a.category} index={i + 1}>
                                  <Text strong style={{ color: '#1677ff' }}>฿{fmt(a.amount)}</Text>
                                </Table.Summary.Cell>
                              ))}
                              <Table.Summary.Cell index={monthlyAllocs.length + 1}>
                                <Text strong>฿{fmt(totalAllocMo * 12)}</Text>
                              </Table.Summary.Cell>
                              <Table.Summary.Cell index={monthlyAllocs.length + 2}>
                                <Text strong style={{ color: '#3f8600' }}>฿{fmt(remainingMo * 12)}</Text>
                              </Table.Summary.Cell>
                            </Table.Summary.Row>
                          )}
                        />
                      </Card>

                      {/* Tax savings summary for this year */}
                      <Alert
                        type="success"
                        showIcon
                        message={`ลงทุน ฿${fmt(totalAllocMo * 12)}/ปี → ประหยัดภาษี ฿${fmt(row.taxSaved)}/ปี (สะสม ฿${fmt(row.cumulativeSaved)})`}
                        style={{ marginBottom: 4 }}
                      />
                    </div>
                  ),
                }
              })}
            />
          </>
        )}
      </Modal>

      <Card title="Country / Tax System" size="small" style={{ marginTop: 16 }}>
        <Select value={plan.tax_country || 'TH'} onChange={(v) => handleUpdate('tax_country', v)} style={{ width: 200 }}
          options={[
            { label: 'Thailand', value: 'TH' },
            { label: 'USA', value: 'US' },
            { label: 'Singapore', value: 'SG' },
            { label: 'Other (flat 20%)', value: 'OTHER' },
          ]}
        />
      </Card>

      <Card title="Tax Brackets" style={{ marginTop: 16 }}>
        <Table dataSource={tax.brackets.filter((b) => b.taxable > 0)} columns={bracketCols} rowKey="range" pagination={false} size="small" />
      </Card>

      {isTH && (
        <>
          <Card title="Retirement Fund Combined Cap (500,000)" style={{ marginTop: 16 }}>
            <Progress percent={Math.min(100, (tax.combinedDeduction / 500_000) * 100)} format={() => `฿${fmt(tax.combinedDeduction)} / 500,000`} />
            {tax.combinedDeduction < 500_000 && (
              <Text type="success" style={{ display: 'block', marginTop: 8 }}>
                ฿{fmt(500_000 - tax.combinedDeduction)} room to invest more for tax savings
              </Text>
            )}
          </Card>

          <Card title="Personal & Family" size="small" style={{ marginTop: 16 }}>
            <Text type="secondary" style={{ display: 'block', marginBottom: 8 }}>Personal deduction ฿60,000 is applied automatically</Text>
            <Row gutter={[12, 12]}>
              <Col span={6}>
                <Text type="secondary">Spouse (no income)</Text>
                <br />
                <Switch checked={plan.has_spouse_no_income} onChange={(v) => handleUpdate('has_spouse_no_income', v)} checkedChildren="฿60,000" unCheckedChildren="No" />
              </Col>
              <Col span={6}>
                <Text type="secondary">Children</Text>
                <DebouncedNumber value={plan.children_count} onCommit={(v) => handleUpdate('children_count', v)} min={0} max={10} />
              </Col>
              <Col span={6}>
                <Text type="secondary">Born after 2018</Text>
                <DebouncedNumber value={plan.children_born_2018_plus} onCommit={(v) => handleUpdate('children_born_2018_plus', v)} min={0} max={plan.children_count || 0} />
              </Col>
              <Col span={6}>
                <Text type="secondary">Parents (age 60+)</Text>
                <DebouncedNumber value={plan.parent_care_count} onCommit={(v) => handleUpdate('parent_care_count', v)} min={0} max={4} />
              </Col>
            </Row>
            <Row gutter={[12, 12]} style={{ marginTop: 8 }}>
              <Col span={6}>
                <Text type="secondary">Disabled persons</Text>
                <DebouncedNumber value={plan.disabled_care_count} onCommit={(v) => handleUpdate('disabled_care_count', v)} min={0} max={10} />
              </Col>
            </Row>
          </Card>

          <Card title="Insurance" size="small" style={{ marginTop: 16 }}>
            <Row gutter={[12, 12]}>
              <Col span={6}>
                <Text type="secondary">Life Insurance (max 100k)</Text>
                <DebouncedNumber value={plan.life_insurance_premium} onCommit={(v) => handleUpdate('life_insurance_premium', v)} max={100000} />
              </Col>
              <Col span={6}>
                <Text type="secondary">Health Insurance (max 25k)</Text>
                <DebouncedNumber value={plan.health_insurance_premium} onCommit={(v) => handleUpdate('health_insurance_premium', v)} max={25000} />
              </Col>
              <Col span={6}>
                <Text type="secondary">Parent Health (max 15k)</Text>
                <DebouncedNumber value={plan.parent_health_insurance} onCommit={(v) => handleUpdate('parent_health_insurance', v)} max={15000} />
              </Col>
              <Col span={6}>
                <Text type="secondary">Pension Insurance/yr (max 200k)</Text>
                <DebouncedNumber value={plan.pension_insurance_yearly} onCommit={(v) => handleUpdate('pension_insurance_yearly', v)} max={200000} />
              </Col>
            </Row>
          </Card>

          <Card title="Investment Deductions" size="small" style={{ marginTop: 16 }}>
            <Row gutter={[12, 12]}>
              <Col span={6}>
                <Text type="secondary">Thai ESG/yr (max 300k)</Text>
                <DebouncedNumber value={plan.thai_esg_yearly} onCommit={(v) => handleUpdate('thai_esg_yearly', v)} max={300000} />
              </Col>
              <Col span={6}>
                <Text type="secondary">{"Nat'l Savings Fund (max 30k)"}</Text>
                <DebouncedNumber value={plan.national_savings_fund} onCommit={(v) => handleUpdate('national_savings_fund', v)} max={30000} />
              </Col>
              <Col span={6}>
                <Text type="secondary">Social Enterprise (max 100k)</Text>
                <DebouncedNumber value={plan.social_enterprise_invest} onCommit={(v) => handleUpdate('social_enterprise_invest', v)} max={100000} />
              </Col>
              <Col span={6}>
                <Text type="secondary">TISA Account (2026+, max 800k)</Text>
                <DebouncedNumber value={plan.tisa_yearly} onCommit={(v) => handleUpdate('tisa_yearly', v)} max={800000} />
                <Text type="secondary" style={{ fontSize: 11 }}>
                  {(plan.gross_salary * 12) <= 1_500_000 ? 'Deduction: 1.3x' : 'Deduction: 0.7x'}
                </Text>
              </Col>
            </Row>
          </Card>

          <Card title="Government Measures" size="small" style={{ marginTop: 16 }}>
            <Row gutter={[12, 12]}>
              <Col span={6}>
                <Text type="secondary">Housing Loan Interest (max 100k)</Text>
                <DebouncedNumber value={plan.housing_loan_interest} onCommit={(v) => handleUpdate('housing_loan_interest', v)} max={100000} />
              </Col>
              <Col span={6}>
                <Text type="secondary">Easy E-Receipt (max 50k)</Text>
                <DebouncedNumber value={plan.e_receipt} onCommit={(v) => handleUpdate('e_receipt', v)} max={50000} />
              </Col>
              <Col span={6}>
                <Text type="secondary">Travel Deduction (max 30k)</Text>
                <DebouncedNumber value={plan.travel_deduct} onCommit={(v) => handleUpdate('travel_deduct', v)} max={30000} />
              </Col>
            </Row>
          </Card>

          {tax.dividendCredit && (
            <Card
              title="เครดิตภาษีเงินปันผล (Dividend Tax Credit)"
              size="small"
              style={{ marginTop: 16 }}
              extra={
                tax.dividendCredit.shouldIncludeInFiling
                  ? <Tag color="green">Include in filing — save ฿{fmt(tax.dividendCredit.netBenefit)}</Tag>
                  : <Tag color="orange">Keep 10% withholding (simpler)</Tag>
              }
            >
              <Row gutter={[16, 16]}>
                <Col span={6}><Statistic title="Annual Dividends" value={tax.dividendCredit.totalDividend} prefix="฿" precision={0} /></Col>
                <Col span={6}><Statistic title="Tax Credit (20/80)" value={tax.dividendCredit.taxCredit} prefix="฿" precision={0} valueStyle={{ color: '#52c41a' }} /></Col>
                <Col span={6}><Statistic title="10% Withholding" value={tax.dividendCredit.withholdingTax} prefix="฿" precision={0} /></Col>
                <Col span={6}><Statistic title="Net Benefit" value={tax.dividendCredit.netBenefit} prefix={tax.dividendCredit.netBenefit >= 0 ? '+฿' : '-฿'} precision={0} valueStyle={{ color: tax.dividendCredit.netBenefit >= 0 ? '#3f8600' : '#cf1322' }} /></Col>
              </Row>
              <Descriptions column={2} size="small" bordered style={{ marginTop: 12 }}>
                <Descriptions.Item label="Gross-up Income">฿{fmt(tax.dividendCredit.grossUpIncome)}</Descriptions.Item>
                <Descriptions.Item label="Tax if Included in Filing">฿{fmt(tax.dividendCredit.taxIfIncluded)}</Descriptions.Item>
                <Descriptions.Item label="Corporate Tax Rate">{tax.dividendCredit.corporateTaxRate}%</Descriptions.Item>
                <Descriptions.Item label="Recommendation">
                  {tax.dividendCredit.shouldIncludeInFiling
                    ? <Text type="success">Include dividends in annual tax filing — you get ฿{fmt(tax.dividendCredit.netBenefit)} refund</Text>
                    : <Text type="warning">Keep the 10% withholding as final tax — filing would cost you more</Text>
                  }
                </Descriptions.Item>
              </Descriptions>
            </Card>
          )}

          <Card title="Donations" size="small" style={{ marginTop: 16 }}>
            <Row gutter={[12, 12]}>
              <Col span={8}>
                <Text type="secondary">General Donation (max 10% of net)</Text>
                <DebouncedNumber value={plan.donation} onCommit={(v) => handleUpdate('donation', v)} />
              </Col>
              <Col span={8}>
                <Text type="secondary">Hospital Donation (2x deduction)</Text>
                <DebouncedNumber value={plan.hospital_donation} onCommit={(v) => handleUpdate('hospital_donation', v)} />
              </Col>
              <Col span={8}>
                <Text type="secondary">Political Donation (max 10k)</Text>
                <DebouncedNumber value={plan.political_donation} onCommit={(v) => handleUpdate('political_donation', v)} max={10000} />
              </Col>
            </Row>
          </Card>
        </>
      )}
    </>
  )
}

// ── Timeline Tab ─────────────────────────────────────────────────────────────

const TimelineTab: React.FC<{
  plan: LifePlan; sim: SimulationRow[]; workEnd: SimulationRow | undefined
  noMoney: SimulationRow | undefined; last: SimulationRow | undefined
}> = ({ plan, sim, workEnd, noMoney, last }) => {
  const columns = [
    { title: 'Age', dataIndex: 'age', key: 'age', render: (v: number) => <Text strong>{v}</Text>, width: 50 },
    { title: 'Phase', dataIndex: 'phase', key: 'phase', render: (v: string) => <Tag color={v === 'work' ? 'blue' : 'green'}>{v === 'work' ? 'Work' : 'Retire'}</Tag>, width: 80 },
    { title: 'Salary', dataIndex: 'salary', key: 'salary', render: (v: number) => v > 0 ? `฿${fmt(v)}` : '—', width: 100 },
    { title: 'Tax', dataIndex: 'tax', key: 'tax', render: (v: number) => v > 0 ? <Text type="danger">฿{fmt(v)}</Text> : '—', width: 80 },
    { title: 'Free/Mo', key: 'free', render: (_: unknown, r: SimulationRow) => r.phase === 'work' ? <Text type={r.freeMonthly >= 0 ? 'success' : 'danger'}>฿{fmt(r.freeMonthly)}</Text> : <Text type="warning">Spend ฿{fmt(r.retireSpendMonthly || 0)}</Text>, width: 100 },
    { title: 'PVD', dataIndex: 'pvd', key: 'pvd', render: (v: number) => `฿${fmtM(v)}`, width: 90 },
    { title: 'RMF+SSF', key: 'rmfssf', render: (_: unknown, r: SimulationRow) => `฿${fmtM(r.rmf + r.ssf)}`, width: 90 },
    { title: 'Stocks', key: 'stocks', render: (_: unknown, r: SimulationRow) => `฿${fmtM(r.assets.reduce((s, a) => s + a.value, 0))}`, width: 90 },
    { title: 'Savings', dataIndex: 'generalSavings', key: 'gen', render: (v: number) => `฿${fmtM(v)}`, width: 90 },
    { title: 'Total', dataIndex: 'totalWealth', key: 'total', render: (v: number) => <Text strong type={v > 0 ? undefined : 'danger'}>฿{fmtM(v)}</Text>, width: 100 },
  ]

  // Show every 5th year + key years
  const filteredSim = sim.filter((d) =>
    d.age % 5 === 0 || d.age === plan.current_age + 1 || d.age === plan.retire_age ||
    d.age === plan.retire_age + 1 || d.age === plan.end_age || d.totalWealth <= 0
  )

  return (
    <>
      {workEnd && (
        <Card title={`Assets at Retirement (Age ${plan.retire_age})`} style={{ marginBottom: 16 }}>
          <Row gutter={16}>
            <Col span={6}><Statistic title="PVD" value={workEnd.pvd} prefix="฿" precision={0} /></Col>
            <Col span={6}><Statistic title="RMF + SSF" value={workEnd.rmf + workEnd.ssf} prefix="฿" precision={0} /></Col>
            <Col span={6}><Statistic title="Stocks" value={workEnd.assets.reduce((s, a) => s + a.value, 0)} prefix="฿" precision={0} /></Col>
            <Col span={6}><Statistic title="Total" value={workEnd.totalWealth} prefix="฿" precision={0} valueStyle={{ color: '#722ed1', fontWeight: 700 }} /></Col>
          </Row>
        </Card>
      )}

      <Alert
        type={noMoney ? 'error' : 'success'}
        message={noMoney ? `Money runs out at age ${noMoney.age}` : `Money lasts to ${plan.end_age} — ฿${fmtM(last?.totalWealth || 0)} remaining`}
        style={{ marginBottom: 16 }}
      />

      <Table dataSource={filteredSim} columns={columns} rowKey="year" pagination={false} size="small" scroll={{ x: 900 }} />
    </>
  )
}

// ── Analysis Tab ─────────────────────────────────────────────────────────────

const AnalysisTab: React.FC<{
  plan: LifePlan
  analysis: ReturnType<typeof usePlannerStore.getState>['analysis']
  fetchAnalysis: (planId: string, months?: number) => Promise<void>
}> = ({ plan, analysis, fetchAnalysis }) => {
  const [lookback, setLookback] = useState(3)
  const [loading, setLoading] = useState(false)

  const handleFetch = async () => {
    setLoading(true)
    try {
      await fetchAnalysis(plan.id, lookback)
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      <Card style={{ marginBottom: 16 }}>
        <Space>
          <Text>Lookback period:</Text>
          <Segmented
            options={[
              { label: '1 Month', value: 1 },
              { label: '3 Months', value: 3 },
              { label: '6 Months', value: 6 },
              { label: '12 Months', value: 12 },
            ]}
            value={lookback}
            onChange={(v) => setLookback(v as number)}
          />
          <Button type="primary" icon={<ThunderboltOutlined />} onClick={handleFetch} loading={loading}>Analyze Spending</Button>
        </Space>
      </Card>

      {!analysis && <Empty description="Click 'Analyze Spending' to compare your actual spending against your plan" />}

      {analysis && (
        <>
          <Row gutter={[16, 16]}>
            <Col span={8}>
              <Card><Statistic title="Plan Budget / Month" value={analysis.plan_free_cash_monthly} prefix="฿" precision={0} valueStyle={{ color: '#1677ff' }} /></Card>
            </Col>
            <Col span={8}>
              <Card><Statistic title="Actual Spending / Month" value={analysis.actual_spending_monthly} prefix="฿" precision={0} valueStyle={{ color: analysis.gap_monthly >= 0 ? '#3f8600' : '#cf1322' }} /></Card>
            </Col>
            <Col span={8}>
              <Card><Statistic title={analysis.gap_monthly >= 0 ? 'Under Budget' : 'Over Budget'} value={Math.abs(analysis.gap_monthly)} prefix={analysis.gap_monthly >= 0 ? '+฿' : '-฿'} precision={0} valueStyle={{ color: analysis.gap_monthly >= 0 ? '#3f8600' : '#cf1322' }} /></Card>
            </Col>
          </Row>

          {analysis.advice.length > 0 && (
            <Card title="Advice" style={{ marginTop: 16 }}>
              {analysis.advice.map((a, i) => (
                <Alert key={i} message={a} type={a.includes('under budget') || a.includes('well done') || a.includes('aligned') ? 'success' : 'warning'} style={{ marginBottom: 8 }} showIcon />
              ))}
            </Card>
          )}

          {analysis.goal_impacts.length > 0 && (
            <Card title="Goal Impact" style={{ marginTop: 16 }}>
              {analysis.goal_impacts.map((gi) => (
                <Alert
                  key={gi.goal_id}
                  type={gi.delay_months > 0 ? 'error' : 'success'}
                  message={`${gi.goal_name}: ${gi.delay_months > 0 ? `Delayed by ${gi.delay_months} months` : 'On track'}`}
                  description={gi.reason}
                  style={{ marginBottom: 8 }}
                  showIcon
                />
              ))}
            </Card>
          )}

          {analysis.top_expense_categories.length > 0 && (
            <Card title="Top Spending Categories" style={{ marginTop: 16 }}>
              <Row gutter={16}>
                <Col span={10}>
                  <Pie
                    data={analysis.top_expense_categories.slice(0, 8).map((c) => ({
                      type: c.name,
                      value: c.monthly_avg_thb,
                    }))}
                    angleField="value"
                    colorField="type"
                    height={250}
                    innerRadius={0.6}
                    label={{ text: 'type', style: { fontSize: 10 } }}
                    tooltip={{ items: [(d: Record<string, unknown>) => ({ name: String(d.type), value: `฿${fmt(Number(d.value))}` })] }}
                  />
                </Col>
                <Col span={14}>
                  <Table
                    dataSource={analysis.top_expense_categories}
                    columns={[
                      { title: 'Category', dataIndex: 'name', key: 'name', render: (v: string, r: Record<string, unknown>) => (
                        <span><span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: '50%', background: (r.color as string) || '#999', marginRight: 6 }} />{v}</span>
                      )},
                      { title: 'Avg/Month', dataIndex: 'monthly_avg_thb', key: 'avg', render: (v: number) => <Text strong>฿{fmt(v)}</Text>, sorter: (a: { monthly_avg_thb: number }, b: { monthly_avg_thb: number }) => a.monthly_avg_thb - b.monthly_avg_thb },
                      { title: '% of Total', key: 'pct', render: (_: unknown, r: { monthly_avg_thb: number }) => {
                        const total = analysis.top_expense_categories.reduce((s, c) => s + c.monthly_avg_thb, 0)
                        const pct = total > 0 ? (r.monthly_avg_thb / total * 100) : 0
                        return <Progress percent={pct} size="small" format={() => `${pct.toFixed(1)}%`} />
                      }},
                      { title: 'Txns', dataIndex: 'transaction_count', key: 'count', width: 60 },
                    ]}
                    rowKey="name"
                    pagination={false}
                    size="small"
                  />
                </Col>
              </Row>
            </Card>
          )}

          {/* Monthly Spending Comparison */}
          {analysis.monthly_breakdown && analysis.monthly_breakdown.length > 0 && (() => {
            // Group by month, sum per month
            const monthTotals: Record<string, number> = {}
            analysis.monthly_breakdown.forEach((m) => {
              monthTotals[m.year_month] = (monthTotals[m.year_month] || 0) + m.total_thb
            })
            const months = Object.keys(monthTotals).sort()
            const currentMonth = months[months.length - 1]
            const prevMonth = months.length >= 2 ? months[months.length - 2] : null

            // Per-category comparison between current and previous month
            const catThisMonth: Record<string, number> = {}
            const catPrevMonth: Record<string, number> = {}
            analysis.monthly_breakdown.forEach((m) => {
              if (m.year_month === currentMonth) catThisMonth[m.name] = (catThisMonth[m.name] || 0) + m.total_thb
              if (prevMonth && m.year_month === prevMonth) catPrevMonth[m.name] = (catPrevMonth[m.name] || 0) + m.total_thb
            })
            const allCats = [...new Set([...Object.keys(catThisMonth), ...Object.keys(catPrevMonth)])]
            const compData = allCats.map((cat) => ({
              category: cat,
              thisMonth: catThisMonth[cat] || 0,
              prevMonth: catPrevMonth[cat] || 0,
              change: (catThisMonth[cat] || 0) - (catPrevMonth[cat] || 0),
            })).sort((a, b) => b.thisMonth - a.thisMonth)

            return (
              <>
                <Card title={`Monthly Comparison${prevMonth ? ` (${prevMonth} → ${currentMonth})` : ''}`} style={{ marginTop: 16 }}>
                  <Row gutter={16} style={{ marginBottom: 16 }}>
                    {prevMonth && (
                      <>
                        <Col span={8}><Statistic title={prevMonth} value={monthTotals[prevMonth] || 0} prefix="฿" precision={0} /></Col>
                        <Col span={8}><Statistic title={currentMonth} value={monthTotals[currentMonth] || 0} prefix="฿" precision={0} valueStyle={{ color: (monthTotals[currentMonth] || 0) > (monthTotals[prevMonth] || 0) ? '#cf1322' : '#3f8600' }} /></Col>
                        <Col span={8}><Statistic title="Change" value={Math.abs((monthTotals[currentMonth] || 0) - (monthTotals[prevMonth] || 0))} prefix={(monthTotals[currentMonth] || 0) > (monthTotals[prevMonth] || 0) ? '+฿' : '-฿'} precision={0} valueStyle={{ color: (monthTotals[currentMonth] || 0) > (monthTotals[prevMonth] || 0) ? '#cf1322' : '#3f8600' }} /></Col>
                      </>
                    )}
                  </Row>
                  <Table
                    dataSource={compData.slice(0, 15)}
                    columns={[
                      { title: 'Category', dataIndex: 'category', key: 'cat' },
                      ...(prevMonth ? [{ title: prevMonth, dataIndex: 'prevMonth', key: 'prev', render: (v: number) => `฿${fmt(v)}` }] : []),
                      { title: currentMonth || 'This Month', dataIndex: 'thisMonth', key: 'this', render: (v: number) => <Text strong>฿{fmt(v)}</Text> },
                      ...(prevMonth ? [{ title: 'Change', dataIndex: 'change', key: 'change', render: (v: number) => (
                        <Text type={v > 0 ? 'danger' : v < 0 ? 'success' : 'secondary'}>
                          {v > 0 ? '↑' : v < 0 ? '↓' : '—'} ฿{fmt(Math.abs(v))}
                        </Text>
                      )}] : []),
                    ]}
                    rowKey="category"
                    pagination={false}
                    size="small"
                  />
                </Card>

                {months.length > 1 && (
                  <Card title="Spending Trend" style={{ marginTop: 16 }}>
                    <Column
                      data={months.map((m) => ({ month: m, value: monthTotals[m] || 0 }))}
                      xField="month"
                      yField="value"
                      height={200}
                      axis={{ y: { labelFormatter: (v: number) => `฿${fmtM(v)}` } }}
                      style={{ fill: (_: unknown, idx: number) => idx === months.length - 1 ? '#1677ff' : '#91caff' }}
                    />
                  </Card>
                )}
              </>
            )
          })()}
        </>
      )}
    </>
  )
}

// ── Settings Tab ─────────────────────────────────────────────────────────────

const SettingsTab: React.FC<{ plan: LifePlan; onRefresh: () => void }> = ({ plan, onRefresh }) => {
  const handleUpdate = useCallback(async (field: string, value: unknown) => {
    await plannerApi.updatePlan(plan.id, { [field]: value })
    onRefresh()
  }, [plan.id, onRefresh])

  const NumberField: React.FC<{ label: string; field: string; value: number; step?: number; suffix?: string }> = ({ label, field, value, step = 1, suffix }) => (
    <div>
      <Text type="secondary">{label}</Text>
      <DebouncedNumber value={value} onCommit={(v) => handleUpdate(field, v)} step={step} suffix={suffix} />
    </div>
  )

  return (
    <>
      <Card title="Personal" style={{ marginBottom: 16 }}>
        <Row gutter={12}>
          <Col span={8}><NumberField label="Current Age" field="current_age" value={plan.current_age} /></Col>
          <Col span={8}><NumberField label="Retire Age" field="retire_age" value={plan.retire_age} /></Col>
          <Col span={8}><NumberField label="Life Expectancy" field="end_age" value={plan.end_age} /></Col>
        </Row>
      </Card>

      <Card title="Income" style={{ marginBottom: 16 }}>
        <Row gutter={12}>
          <Col span={8}><NumberField label="Gross Salary" field="gross_salary" value={plan.gross_salary} step={1000} /></Col>
          <Col span={8}><NumberField label="Side Income/mo" field="side_income_monthly" value={plan.side_income_monthly} step={500} /></Col>
          <Col span={8}><NumberField label="Insurance/year" field="insurance_yearly" value={plan.insurance_yearly} step={1000} /></Col>
        </Row>
        <Row gutter={12} style={{ marginTop: 12 }}>
          <Col span={6}><NumberField label="PVD % (you)" field="pvd_rate" value={plan.pvd_rate} suffix="%" /></Col>
          <Col span={6}><NumberField label="PVD % (employer)" field="pvd_employer_rate" value={plan.pvd_employer_rate} suffix="%" /></Col>
          <Col span={6}><NumberField label="Social Security/mo" field="social_security_monthly" value={plan.social_security_monthly} /></Col>
          <Col span={6}><NumberField label="Retire Spend/mo" field="retire_spend_monthly" value={plan.retire_spend_monthly} step={5000} /></Col>
        </Row>
        <Row gutter={12} style={{ marginTop: 12 }}>
          <Col span={12}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Switch checked={plan.employer_deducts_tax} onChange={(v) => handleUpdate('employer_deducts_tax', v)} />
              <Text>Company deducts tax from salary (หัก ณ ที่จ่าย)</Text>
            </div>
          </Col>
          <Col span={12}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Switch checked={plan.pvd_withdraw_at_retire ?? true} onChange={(v) => handleUpdate('pvd_withdraw_at_retire', v)} />
              <Text>Withdraw PVD at retirement (รับ PVD ก้อนตอนออก)</Text>
            </div>
          </Col>
        </Row>
      </Card>

      <Card title="Savings & Investments" style={{ marginBottom: 16 }}>
        <Row gutter={12}>
          <Col span={6}><NumberField label="Cash Savings" field="cash_savings" value={plan.cash_savings} step={10000} /></Col>
          <Col span={6}><NumberField label="PVD Balance" field="pvd_balance" value={plan.pvd_balance} step={1000} /></Col>
          <Col span={6}><NumberField label="RMF Balance" field="rmf_balance" value={plan.rmf_balance} step={1000} /></Col>
          <Col span={6}><NumberField label="SSF Balance" field="ssf_balance" value={plan.ssf_balance} step={1000} /></Col>
        </Row>
        <Row gutter={12} style={{ marginTop: 12 }}>
          <Col span={8}><NumberField label="RMF/month" field="rmf_per_month" value={plan.rmf_per_month} step={500} /></Col>
          <Col span={8}><NumberField label="SSF/month" field="ssf_per_month" value={plan.ssf_per_month} step={500} /></Col>
          <Col span={8}><NumberField label="General Save/month" field="general_save_per_month" value={plan.general_save_per_month} step={1000} /></Col>
        </Row>
      </Card>

      <Card title="Growth Assumptions" style={{ marginBottom: 16 }}>
        <Row gutter={12}>
          <Col span={6}><NumberField label="Salary Growth" field="salary_growth_pct" value={plan.salary_growth_pct} step={0.5} suffix="%" /></Col>
          <Col span={6}><NumberField label="Side Income Growth" field="side_income_growth_pct" value={plan.side_income_growth_pct} step={0.5} suffix="%" /></Col>
          <Col span={6}><NumberField label="Inflation" field="inflation_pct" value={plan.inflation_pct} step={0.5} suffix="%" /></Col>
          <Col span={6}><NumberField label="Return (work)" field="invest_return_work_pct" value={plan.invest_return_work_pct} step={0.5} suffix="%" /></Col>
        </Row>
        <Row gutter={12} style={{ marginTop: 12 }}>
          <Col span={6}><NumberField label="Return (retire)" field="invest_return_retire_pct" value={plan.invest_return_retire_pct} step={0.5} suffix="%" /></Col>
        </Row>
      </Card>

      <Card title="Market API" style={{ marginBottom: 16 }}>
        <Text type="secondary">Provider: </Text>
        <Text strong>Yahoo Finance (yfinance)</Text>
        <br />
        <Text type="secondary" style={{ fontSize: 12 }}>Free, no API key required. Supports SET stocks (.BK), ETFs, and global markets. Prices may have ~15 min delay.</Text>
      </Card>

      <Popconfirm title="Delete this plan and all its data?" onConfirm={async () => {
        await plannerApi.deletePlan(plan.id)
        message.success('Plan deleted')
        window.location.reload()
      }}>
        <Button danger>Delete Plan</Button>
      </Popconfirm>
    </>
  )
}

// ── Create Plan Modal ────────────────────────────────────────────────────────

const CreatePlanModal: React.FC<{
  open: boolean; onClose: () => void; form: ReturnType<typeof Form.useForm<Record<string, unknown>>>[0]; onFinish: (values: Record<string, unknown>) => void
}> = ({ open, onClose, form, onFinish }) => (
  <Modal title="Create Life Plan" open={open} onCancel={onClose} onOk={() => form.submit()} okText="Create" width={600}>
    <Form form={form} layout="vertical" onFinish={onFinish} initialValues={{
      name: 'My Plan', current_age: 30, retire_age: 55, end_age: 80,
      gross_salary: 50000, side_income_monthly: 0, pvd_rate: 4, pvd_employer_rate: 4,
      social_security_monthly: 875, insurance_yearly: 30000,
      salary_growth_pct: 5, inflation_pct: 3, invest_return_work_pct: 7,
      invest_return_retire_pct: 4, retire_spend_monthly: 50000,
    }}>
      <Form.Item name="name" label="Plan Name" rules={[{ required: true }]}><Input /></Form.Item>
      <Row gutter={12}>
        <Col span={8}><Form.Item name="current_age" label="Your Age" rules={[{ required: true }]}><InputNumber style={{ width: '100%' }} /></Form.Item></Col>
        <Col span={8}><Form.Item name="retire_age" label="Retire At" rules={[{ required: true }]}><InputNumber style={{ width: '100%' }} /></Form.Item></Col>
        <Col span={8}><Form.Item name="end_age" label="Life Expectancy" rules={[{ required: true }]}><InputNumber style={{ width: '100%' }} /></Form.Item></Col>
      </Row>
      <Row gutter={12}>
        <Col span={8}><Form.Item name="gross_salary" label="Gross Salary" rules={[{ required: true }]}><InputNumber style={{ width: '100%' }} /></Form.Item></Col>
        <Col span={8}><Form.Item name="side_income_monthly" label="Side Income/mo"><InputNumber style={{ width: '100%' }} /></Form.Item></Col>
        <Col span={8}><Form.Item name="retire_spend_monthly" label="Retire Spend/mo"><InputNumber style={{ width: '100%' }} /></Form.Item></Col>
      </Row>
    </Form>
  </Modal>
)

export default Planner
