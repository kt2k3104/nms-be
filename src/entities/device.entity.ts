import { Column, Entity, PrimaryColumn } from 'typeorm';
@Entity('devices')
export class Device {
  @PrimaryColumn({length:80}) id:string;
  @Column({length:100}) name:string;
  @Column({length:253}) host:string;
  @Column({default:'simulator',length:30}) source:string;
  @Column({type:'timestamptz'}) last_seen_at:Date;
}
