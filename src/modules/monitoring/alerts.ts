import { IngestDto } from './ingest.dto';
export function evaluateAlerts(d:IngestDto):string[] {
  const a:string[]=[];
  if(d.reachable===false && !d.snmp_ok) a.push('DEVICE_UNREACHABLE');
  else if(!d.snmp_ok) a.push('SNMP_UNAVAILABLE');
  if(d.reachable===false && d.snmp_ok) a.push('ICMP_UNAVAILABLE');
  if(d.latency_ms!=null && d.latency_ms>100) a.push('HIGH_LATENCY');
  if(d.packet_loss!=null && d.packet_loss>10) a.push('PACKET_LOSS');
  if(d.cpu_pct!=null && d.cpu_pct>80) a.push('HIGH_CPU');
  if(d.memory_pct!=null && d.memory_pct>85) a.push('HIGH_MEMORY');
  for(const i of d.interfaces||[]) if(i.admin_status===1 && i.oper_status===2) a.push(`INTERFACE_DOWN:${i.index}`);
  return a;
}
