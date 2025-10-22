"use client"

import * as CollapsiblePrimitive from "@radix-ui/react-collapsible"

function Collapsible({
  className = '',
  ...props
}) {
  return <CollapsiblePrimitive.Root className={`collapsible ${className}`} data-slot="collapsible" {...props} />;
}

function CollapsibleTrigger({
  className = '',
  ...props
}) {
  return (<CollapsiblePrimitive.CollapsibleTrigger className={`collapsible-trigger ${className}`} data-slot="collapsible-trigger" {...props} />);
}

function CollapsibleContent({
  ...props
}) {
  return (<CollapsiblePrimitive.CollapsibleContent data-slot="collapsible-content" {...props} />);
}

export { Collapsible, CollapsibleTrigger, CollapsibleContent }
