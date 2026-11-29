import { useState } from 'react'
import { MultiSelectMenu, type MultiSelectProps } from './MultiSelect'
import { type PickerResource } from './pickerItems'
import { useEntityMultiSelect } from './useEntityMultiSelect'

export type EntityPickerResource = PickerResource

export interface EntityMultiSelectProps extends Omit<
  MultiSelectProps,
  'options'
> {
  resource: EntityPickerResource
}

function ResourceMultiSelect(props: EntityMultiSelectProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const data = useEntityMultiSelect(
    props.resource,
    props.values,
    open,
    query,
    props.disabled,
  )
  return (
    <MultiSelectMenu
      {...props}
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) setQuery('')
      }}
      query={query}
      onQueryChange={setQuery}
      options={data.items.map((item) => ({
        value: item.id,
        label: item.label,
      }))}
      selectedLabel={data.selectedLabel}
      loading={data.loading}
      loadError={data.error}
      onLoadMore={data.loadMore}
    />
  )
}

export function EntityMultiSelect(props: EntityMultiSelectProps) {
  return <ResourceMultiSelect key={props.resource} {...props} />
}
